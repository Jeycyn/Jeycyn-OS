import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import {
  UpstashRedisClient,
  UpstashSlidingWindowRateLimiter,
  UpstashIdempotencyStore,
  isUpstashRedisConfigured,
  resolveUpstashConfig,
  type UpstashContactGuards,
} from '../server/upstashState.ts';
import {
  MAX_CONTACT_BODY_BYTES,
  buildAdminStatusEndpointHandler,
  buildContactEndpointHandler,
  buildHealthEndpointHandler,
  extractTrustedClientIp,
  readJsonBodyWithLimit,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../server/vercelHttp.ts';

interface MockResponseState {
  statusCode: number;
  headers: Record<string, string>;
  bodyText: string;
}

function createMockRes(): { res: VercelLikeResponse; state: MockResponseState } {
  const state: MockResponseState = {
    statusCode: 200,
    headers: {},
    bodyText: '',
  };

  const res = {
    get statusCode() {
      return state.statusCode;
    },
    set statusCode(code: number) {
      state.statusCode = code;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      state.headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      return res;
    },
    getHeader(name: string) {
      return state.headers[name.toLowerCase()];
    },
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(body: unknown) {
      state.bodyText = JSON.stringify(body);
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        state.bodyText = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      }
    },
  } as unknown as VercelLikeResponse;

  return { res, state };
}

function createMockReq(options: {
  method: string;
  headers?: Record<string, string>;
  body?: unknown;
  rawStreamBody?: string;
  remoteAddress?: string;
}): VercelLikeRequest {
  const stream = options.rawStreamBody !== undefined
    ? Readable.from([Buffer.from(options.rawStreamBody, 'utf8')])
    : Readable.from([]);

  const req = Object.assign(stream, {
    method: options.method,
    headers: Object.fromEntries(
      Object.entries(options.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])
    ),
    socket: { remoteAddress: options.remoteAddress ?? '127.0.0.1' },
    ...(options.body !== undefined ? { body: options.body } : {}),
  }) as unknown as VercelLikeRequest;

  return req;
}

/**
 * In-memory fake Upstash REST server faithful to the Lua scripts in server/upstashState.ts.
 * Supports concurrent request simulation across separate "serverless instances".
 */
function createFakeUpstashFetch(options?: { failNext?: boolean; failAll?: boolean }) {
  const zsets = new Map<string, Array<{ member: string; score: number }>>();
  const kv = new Map<string, { value: string; expiresAt: number }>();
  let failNext = Boolean(options?.failNext);
  const failAll = Boolean(options?.failAll);

  const now = () => Date.now();
  const getKv = (key: string): string | null => {
    const entry = kv.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      kv.delete(key);
      return null;
    }
    return entry.value;
  };

  const fetchFn: typeof fetch = async (_input, init) => {
    if (failAll || failNext) {
      failNext = false;
      throw new Error('ECONNREFUSED');
    }

    const args = JSON.parse(String(init?.body ?? '[]')) as Array<string | number>;
    const cmd = String(args[0]);

    if (cmd === 'GET') {
      return new Response(JSON.stringify({ result: getKv(String(args[1])) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (cmd === 'ZREM') {
      const key = String(args[1]);
      const member = String(args[2]);
      const list = zsets.get(key) ?? [];
      zsets.set(
        key,
        list.filter((entry) => entry.member !== member)
      );
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    }

    if (cmd === 'EVAL') {
      const script = String(args[1]);
      const key = String(args[3]);

      // Rate-limit Lua script
      if (script.includes('ZREMRANGEBYSCORE')) {
        const ts = Number(args[4]);
        const windowMs = Number(args[5]);
        const maxReq = Number(args[6]);
        const member = String(args[7]);
        const cutoff = ts - windowMs;
        const recent = (zsets.get(key) ?? [])
          .filter((entry) => entry.score > cutoff)
          .sort((a, b) => a.score - b.score);

        if (recent.length >= maxReq) {
          const oldestScore = recent[0]?.score ?? ts;
          const retryAfter = Math.max(1, Math.ceil((oldestScore + windowMs - ts) / 1000));
          zsets.set(key, recent);
          return new Response(JSON.stringify({ result: [0, 0, retryAfter, ''] }), { status: 200 });
        }

        recent.push({ member, score: ts });
        zsets.set(key, recent);
        return new Response(
          JSON.stringify({ result: [1, Math.max(0, maxReq - recent.length), 0, member] }),
          { status: 200 }
        );
      }

      // Idempotency acquire Lua script
      if (script.includes("state = 'inflight'")) {
        const payloadHash = String(args[4]);
        const lockToken = String(args[5]);
        const inflightTtlMs = Number(args[6]);
        const existing = getKv(key);

        if (!existing) {
          kv.set(key, {
            value: JSON.stringify({ state: 'inflight', payloadHash, lockToken }),
            expiresAt: now() + inflightTtlMs,
          });
          return new Response(JSON.stringify({ result: ['acquired', lockToken] }), { status: 200 });
        }

        const parsed = JSON.parse(existing) as {
          state: 'inflight' | 'completed';
          payloadHash: string;
        };
        if (parsed.payloadHash !== payloadHash) {
          return new Response(JSON.stringify({ result: ['conflict', ''] }), { status: 200 });
        }
        if (parsed.state === 'completed') {
          return new Response(JSON.stringify({ result: ['hit', existing] }), { status: 200 });
        }
        return new Response(JSON.stringify({ result: ['inflight', ''] }), { status: 200 });
      }

      // Idempotency commit Lua script
      if (script.includes('redis.call(\'SET\', key, record')) {
        const lockToken = String(args[4]);
        const record = String(args[5]);
        const ttlMs = Number(args[6]);
        const existing = getKv(key);
        if (!existing) return new Response(JSON.stringify({ result: 0 }), { status: 200 });
        const parsed = JSON.parse(existing) as { lockToken?: string };
        if (parsed.lockToken !== lockToken) {
          return new Response(JSON.stringify({ result: 0 }), { status: 200 });
        }
        kv.set(key, { value: record, expiresAt: now() + ttlMs });
        return new Response(JSON.stringify({ result: 1 }), { status: 200 });
      }

      // Idempotency release Lua script
      if (script.includes("redis.call('DEL', key)")) {
        const lockToken = String(args[4]);
        const existing = getKv(key);
        if (!existing) return new Response(JSON.stringify({ result: 0 }), { status: 200 });
        const parsed = JSON.parse(existing) as { lockToken?: string };
        if (parsed.lockToken !== lockToken) {
          return new Response(JSON.stringify({ result: 0 }), { status: 200 });
        }
        kv.delete(key);
        return new Response(JSON.stringify({ result: 1 }), { status: 200 });
      }
    }

    return new Response(JSON.stringify({ error: 'Unsupported command' }), { status: 400 });
  };

  const makeGuards = (): UpstashContactGuards => {
    const redis = new UpstashRedisClient({
      url: 'https://test-redis.upstash.io',
      token: 'test-token-value-1234567890',
      fetchFn,
    });
    const windowMs = 15 * 60 * 1000;
    return {
      ipLimiter: new UpstashSlidingWindowRateLimiter({
        redis,
        windowMs,
        maxRequests: 5,
        keyPrefix: 'ip',
      }),
      emailLimiter: new UpstashSlidingWindowRateLimiter({
        redis,
        windowMs,
        maxRequests: 3,
        keyPrefix: 'ip-email',
      }),
      globalEmailLimiter: new UpstashSlidingWindowRateLimiter({
        redis,
        windowMs,
        maxRequests: 15,
        keyPrefix: 'email',
      }),
      idempotencyStore: new UpstashIdempotencyStore({
        redis,
        ttlMs: windowMs,
        inFlightTtlMs: 60 * 1000,
      }),
    };
  };

  return { fetchFn, makeGuards, kv, zsets };
}

const VALID_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  VERCEL: '1',
  APP_URL: 'https://jeffbyron.vercel.app',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_server_only_key_1234567890',
  VITE_SUPABASE_URL: 'https://project.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'public-anon-key-1234567890',
  RESEND_API_KEY: 're_test_key_1234567890',
  UPSTASH_REDIS_REST_URL: 'https://test-redis.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'test-token-value-1234567890',
};

const makePayload = (overrides?: Record<string, unknown>) => ({
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  topic: 'Collaboration',
  message: 'Hello, I would like to discuss a software engineering project.',
  website: '',
  formLoadedAtMs: 1_000_000,
  idempotencyKey: 'draft-key-000001',
  ...overrides,
});

test('resolveUpstashConfig enforces HTTPS and rejects placeholders or short tokens', () => {
  assert.equal(resolveUpstashConfig({}), null);
  assert.equal(
    isUpstashRedisConfigured({
      UPSTASH_REDIS_REST_URL: 'http://insecure.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'valid-length-token-123456',
    }),
    false
  );
  assert.equal(
    isUpstashRedisConfigured({
      UPSTASH_REDIS_REST_URL: 'https://your_upstash.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'valid-length-token-123456',
    }),
    false
  );
  assert.equal(
    isUpstashRedisConfigured({
      UPSTASH_REDIS_REST_URL: 'https://clean.upstash.io/',
      UPSTASH_REDIS_REST_TOKEN: 'short',
    }),
    false
  );
  assert.deepEqual(
    resolveUpstashConfig({
      UPSTASH_REDIS_REST_URL: 'https://clean.upstash.io/',
      UPSTASH_REDIS_REST_TOKEN: 'valid-length-token-123456',
    }),
    { url: 'https://clean.upstash.io', token: 'valid-length-token-123456' }
  );
});

test('health endpoint returns minimal readiness contract and enforces methods', () => {
  const handler = buildHealthEndpointHandler(VALID_ENV);

  const ok = createMockRes();
  handler(createMockReq({ method: 'GET' }), ok.res);
  assert.equal(ok.state.statusCode, 200);
  assert.equal(ok.state.headers['x-robots-tag'], 'noindex, nofollow, noarchive');
  assert.equal(ok.state.headers['cache-control'], 'no-store');
  const parsed = JSON.parse(ok.state.bodyText) as Record<string, unknown>;
  assert.equal(parsed.ok, true);
  assert.equal(typeof parsed.timestamp, 'string');
  assert.deepEqual(Object.keys(parsed).sort(), ['ok', 'timestamp']);

  const badMethod = createMockRes();
  handler(createMockReq({ method: 'POST' }), badMethod.res);
  assert.equal(badMethod.state.statusCode, 405);
  assert.match(badMethod.state.headers.allow, /GET/);

  const preflight = createMockRes();
  handler(createMockReq({ method: 'OPTIONS' }), preflight.res);
  assert.equal(preflight.state.statusCode, 204);
});

test('admin status handler preserves method validation, 401/403/503, and 200 owner checks', async () => {
  const badMethod = createMockRes();
  await buildAdminStatusEndpointHandler({ env: VALID_ENV })(
    createMockReq({ method: 'POST' }),
    badMethod.res
  );
  assert.equal(badMethod.state.statusCode, 405);

  const missingAuth = createMockRes();
  await buildAdminStatusEndpointHandler({ env: VALID_ENV })(
    createMockReq({ method: 'GET' }),
    missingAuth.res
  );
  assert.equal(missingAuth.state.statusCode, 401);

  const invalidJwt = createMockRes();
  await buildAdminStatusEndpointHandler({
    env: VALID_ENV,
    verifyFn: async () => ({ authorized: false, reason: 'unauthenticated' }),
  })(createMockReq({ method: 'GET', headers: { authorization: 'Bearer bad.jwt' } }), invalidJwt.res);
  assert.equal(invalidJwt.state.statusCode, 401);

  const nonOwner = createMockRes();
  await buildAdminStatusEndpointHandler({
    env: VALID_ENV,
    verifyFn: async () => ({ authorized: false, reason: 'unauthorized' }),
  })(createMockReq({ method: 'GET', headers: { authorization: 'Bearer user.jwt' } }), nonOwner.res);
  assert.equal(nonOwner.state.statusCode, 403);

  const unconfigured = createMockRes();
  await buildAdminStatusEndpointHandler({
    env: VALID_ENV,
    verifyFn: async () => ({ authorized: false, reason: 'unconfigured' }),
  })(
    createMockReq({ method: 'GET', headers: { authorization: 'Bearer owner.jwt' } }),
    unconfigured.res
  );
  assert.equal(unconfigured.state.statusCode, 503);

  const authorized = createMockRes();
  await buildAdminStatusEndpointHandler({
    env: VALID_ENV,
    verifyFn: async () => ({ authorized: true, userId: 'owner-1', email: 'owner@example.com' }),
  })(
    createMockReq({ method: 'GET', headers: { authorization: 'Bearer owner.jwt' } }),
    authorized.res
  );
  assert.equal(authorized.state.statusCode, 200);
  const body = JSON.parse(authorized.state.bodyText) as Record<string, unknown>;
  assert.equal(body.ok, true);
  assert.equal(body.ownerAuthorizationVerified, true);
  assert.equal(body.adminUsersVerified, true);
  assert.equal(authorized.state.headers['x-robots-tag'], 'noindex, nofollow, noarchive');
});

test('extractTrustedClientIp trusts Vercel headers and ignores spoofed headers outside Vercel', () => {
  assert.equal(
    extractTrustedClientIp(
      createMockReq({
        method: 'POST',
        headers: {
          'x-vercel-forwarded-for': '203.0.113.10, 10.0.0.1',
          'x-forwarded-for': '198.51.100.99',
        },
        remoteAddress: '127.0.0.1',
      }),
      { VERCEL: '1' }
    ),
    '203.0.113.10'
  );

  assert.equal(
    extractTrustedClientIp(
      createMockReq({
        method: 'POST',
        headers: {
          'x-forwarded-for': '198.51.100.99',
          'x-real-ip': '198.51.100.88',
        },
        remoteAddress: '::ffff:192.0.2.5',
      }),
      {}
    ),
    '192.0.2.5'
  );
});

test('readJsonBodyWithLimit enforces 32 KB limit for Content-Length, parsed body, and raw streams', async () => {
  const oversized = 'a'.repeat(MAX_CONTACT_BODY_BYTES + 10);

  const clFail = await readJsonBodyWithLimit(
    createMockReq({
      method: 'POST',
      headers: { 'content-length': String(MAX_CONTACT_BODY_BYTES + 1) },
      body: { ok: true },
    })
  );
  assert.equal(clFail.ok, false);
  if (!clFail.ok) assert.equal(clFail.status, 413);

  const parsedFail = await readJsonBodyWithLimit(
    createMockReq({ method: 'POST', body: { message: oversized } })
  );
  assert.equal(parsedFail.ok, false);
  if (!parsedFail.ok) assert.equal(parsedFail.status, 413);

  const streamFail = await readJsonBodyWithLimit(
    createMockReq({ method: 'POST', rawStreamBody: JSON.stringify({ message: oversized }) })
  );
  assert.equal(streamFail.ok, false);
  if (!streamFail.ok) assert.equal(streamFail.status, 413);

  const invalidJson = await readJsonBodyWithLimit(
    createMockReq({ method: 'POST', rawStreamBody: '{bad-json' })
  );
  assert.equal(invalidJson.ok, false);
  if (!invalidJson.ok) assert.equal(invalidJson.status, 400);
});

test('contact handler fails closed with 503 when Redis is unconfigured or unavailable', async () => {
  let deliverCalls = 0;
  const unconfiguredHandler = buildContactEndpointHandler({
    env: { ...VALID_ENV, UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' },
    createGuardsFn: () => null,
    nowFn: () => 1_005_000,
    submitDbFn: async () => {
      deliverCalls += 1;
      return {
        httpStatus: 201,
        body: {
          ok: true,
          code: 'ENQUIRY_STORED',
          message: 'Saved',
          persisted: true,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    },
  });

  const res1 = createMockRes();
  await unconfiguredHandler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.1' },
      body: makePayload(),
    }),
    res1.res
  );
  assert.equal(res1.state.statusCode, 503);
  assert.equal(deliverCalls, 0);

  const down = createFakeUpstashFetch({ failAll: true });
  const downHandler = buildContactEndpointHandler({
    env: VALID_ENV,
    createGuardsFn: down.makeGuards,
    nowFn: () => 1_005_000,
    submitDbFn: async () => {
      deliverCalls += 1;
      return {
        httpStatus: 201,
        body: {
          ok: true,
          code: 'ENQUIRY_STORED',
          message: 'Saved',
          persisted: true,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    },
  });

  const res2 = createMockRes();
  await downHandler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.1' },
      body: makePayload(),
    }),
    res2.res
  );
  assert.equal(res2.state.statusCode, 503);
  assert.equal(deliverCalls, 0);
});

test('distributed rate limiting enforces IP+email (3/15m), IP (5/15m), and global email (15/15m) with Retry-After', async () => {
  const upstash = createFakeUpstashFetch();
  let calls = 0;

  const handler = buildContactEndpointHandler({
    env: VALID_ENV,
    createGuardsFn: upstash.makeGuards,
    nowFn: () => 1_005_000,
    submitDbFn: async () => {
      calls += 1;
      return {
        httpStatus: 201,
        body: {
          ok: true,
          code: 'ENQUIRY_STORED',
          message: 'Saved',
          persisted: true,
          enquiryId: `enq-${calls}`,
          emailDispatched: true,
          emailStatus: 'sent',
        },
      };
    },
  });

  // Same IP + email: 3 allowed, 4th blocked (429 + Retry-After)
  for (let i = 1; i <= 3; i += 1) {
    const r = createMockRes();
    await handler(
      createMockReq({
        method: 'POST',
        headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.20' },
        body: makePayload({ idempotencyKey: `ip-email-key-00${i}`, message: `Project enquiry number ${i} with enough length.` }),
      }),
      r.res
    );
    assert.equal(r.state.statusCode, 201);
  }
  const fourthEmail = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.20' },
      body: makePayload({ idempotencyKey: 'ip-email-key-004', message: 'Project enquiry number 4 with enough length.' }),
    }),
    fourthEmail.res
  );
  assert.equal(fourthEmail.state.statusCode, 429);
  assert.ok(Number(fourthEmail.state.headers['retry-after']) >= 1);

  // Same IP, different email: 2 more allowed (total 5/IP), 6th blocked (429)
  for (let i = 4; i <= 5; i += 1) {
    const r = createMockRes();
    await handler(
      createMockReq({
        method: 'POST',
        headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.20' },
        body: makePayload({
          email: `other${i}@example.com`,
          idempotencyKey: `ip-only-key-000${i}`,
          message: `Unique IP enquiry number ${i} with enough length.`,
        }),
      }),
      r.res
    );
    assert.equal(r.state.statusCode, 201);
  }
  const sixthIp = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.20' },
      body: makePayload({
        email: 'sixth@example.com',
        idempotencyKey: 'ip-only-key-0006',
        message: 'Unique IP enquiry number 6 with enough length.',
      }),
    }),
    sixthIp.res
  );
  assert.equal(sixthIp.state.statusCode, 429);
  assert.ok(Number(sixthIp.state.headers['retry-after']) >= 1);

  // Global email limit: across distinct IPs, total 15 allowed for global@example.com (3 already? No, fresh email!)
  for (let i = 1; i <= 15; i += 1) {
    const r = createMockRes();
    await handler(
      createMockReq({
        method: 'POST',
        headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': `198.51.100.${i}` },
        body: makePayload({
          email: 'global@example.com',
          idempotencyKey: `global-email-key-${String(i).padStart(2, '0')}`,
          message: `Global email limit check ${i} with enough length.`,
        }),
      }),
      r.res
    );
    assert.equal(r.state.statusCode, 201);
  }
  const sixteenthGlobal = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '198.51.100.200' },
      body: makePayload({
        email: 'global@example.com',
        idempotencyKey: 'global-email-key-16',
        message: 'Global email limit check 16 with enough length.',
      }),
    }),
    sixteenthGlobal.res
  );
  assert.equal(sixteenthGlobal.state.statusCode, 429);
  assert.ok(Number(sixteenthGlobal.state.headers['retry-after']) >= 1);
});

test('distributed idempotency deduplicates concurrent requests, flags payload conflicts, and releases locks on failure', async () => {
  const upstash = createFakeUpstashFetch();
  let deliveries = 0;
  let shouldFail = false;

  const handler = buildContactEndpointHandler({
    env: VALID_ENV,
    createGuardsFn: upstash.makeGuards,
    nowFn: () => 1_005_000,
    waitOptions: { maxWaitMs: 1200, pollIntervalMs: 25 },
    submitDbFn: async () => {
      deliveries += 1;
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (shouldFail) {
        return {
          httpStatus: 502,
          body: {
            ok: false,
            code: 'DATABASE_ERROR',
            message: 'Temporary DB failure',
            persisted: false,
            emailDispatched: false,
            emailStatus: 'not_configured',
          },
        };
      }
      return {
        httpStatus: 201,
        body: {
          ok: true,
          code: 'ENQUIRY_STORED',
          message: 'Saved',
          persisted: true,
          enquiryId: `enq-${deliveries}`,
          emailDispatched: true,
          emailStatus: 'sent',
        },
      };
    },
  });

  // 1. Concurrent identical requests across two handler instances -> single delivery, both get 201
  const r1 = createMockRes();
  const r2 = createMockRes();
  const payload = makePayload({ idempotencyKey: 'concurrent-key-1' });
  await Promise.all([
    handler(
      createMockReq({
        method: 'POST',
        headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.50' },
        body: payload,
      }),
      r1.res
    ),
    handler(
      createMockReq({
        method: 'POST',
        headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.50' },
        body: payload,
      }),
      r2.res
    ),
  ]);
  assert.equal(deliveries, 1);
  assert.equal(r1.state.statusCode, 201);
  assert.equal(r2.state.statusCode, 201);
  const b1 = JSON.parse(r1.state.bodyText) as { duplicate?: boolean };
  const b2 = JSON.parse(r2.state.bodyText) as { duplicate?: boolean };
  assert.equal([Boolean(b1.duplicate), Boolean(b2.duplicate)].sort().join(','), 'false,true');

  // 2. Reused key with different payload -> 409 IDEMPOTENCY_CONFLICT
  const conflict = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.50' },
      body: makePayload({
        idempotencyKey: 'concurrent-key-1',
        message: 'A completely different message reusing the same key.',
      }),
    }),
    conflict.res
  );
  assert.equal(conflict.state.statusCode, 409);
  assert.equal((JSON.parse(conflict.state.bodyText) as { code: string }).code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(deliveries, 1);

  // 3. Transient failure releases lock and rate-limit slot so immediate retry succeeds
  shouldFail = true;
  const failRes = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.60' },
      body: makePayload({ idempotencyKey: 'retry-after-fail-1' }),
    }),
    failRes.res
  );
  assert.equal(failRes.state.statusCode, 502);

  shouldFail = false;
  const retryRes = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.60' },
      body: makePayload({ idempotencyKey: 'retry-after-fail-1' }),
    }),
    retryRes.res
  );
  assert.equal(retryRes.state.statusCode, 201);
});

test('contact handler enforces POST-only, origin check, and delegates direct Resend mode cleanly', async () => {
  const upstash = createFakeUpstashFetch();
  const handler = buildContactEndpointHandler({
    env: {
      ...VALID_ENV,
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
    },
    createGuardsFn: upstash.makeGuards,
    nowFn: () => 1_005_000,
    submitDirectFn: async () => ({
      httpStatus: 200,
      body: {
        ok: true,
        id: 're-msg-1',
        enquiryId: 're-msg-1',
        code: 'ENQUIRY_SENT',
        message: 'Your message has been sent.',
        persisted: false,
        emailDispatched: true,
        emailStatus: 'sent',
      },
    }),
  });

  const wrongMethod = createMockRes();
  await handler(createMockReq({ method: 'GET' }), wrongMethod.res);
  assert.equal(wrongMethod.state.statusCode, 405);

  const badOrigin = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://evil.example', 'x-vercel-forwarded-for': '203.0.113.70' },
      body: makePayload(),
    }),
    badOrigin.res
  );
  assert.equal(badOrigin.state.statusCode, 403);

  const sent = createMockRes();
  await handler(
    createMockReq({
      method: 'POST',
      headers: { origin: 'https://jeffbyron.vercel.app', 'x-vercel-forwarded-for': '203.0.113.70' },
      body: makePayload({ idempotencyKey: 'direct-resend-001' }),
    }),
    sent.res
  );
  assert.equal(sent.state.statusCode, 200);
  assert.equal((JSON.parse(sent.state.bodyText) as { code: string }).code, 'ENQUIRY_SENT');
});

test('local Express server.ts remains intact alongside Vercel API entry points', () => {
  const rootDir = process.cwd();
  assert.equal(fs.existsSync(path.join(rootDir, 'api/health.ts')), true);
  assert.equal(fs.existsSync(path.join(rootDir, 'api/admin/status.ts')), true);
  assert.equal(fs.existsSync(path.join(rootDir, 'api/contact.ts')), true);
  const serverSource = fs.readFileSync(path.join(rootDir, 'server.ts'), 'utf8');
  assert.match(serverSource, /app\.get\('\/api\/health'/);
  assert.match(serverSource, /app\.get\('\/api\/admin\/status'/);
  assert.match(serverSource, /app\.post\('\/api\/contact'/);
});
