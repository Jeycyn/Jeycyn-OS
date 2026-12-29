import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ContactIdempotencyCache,
  handleContactEnquirySubmission,
  isPublicSupabaseConfigured,
  isServerSupabaseConfigured,
  sanitizeServerLogDetail,
  SlidingWindowRateLimiter,
  type UpdateEnquiryEmailStatusInput,
  verifyOwnerBearerToken,
} from '../server/contactApi.ts';

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    senderName: 'Ada Lovelace',
    senderEmail: 'ada@example.com',
    topic: 'Architecture Review',
    message: 'Interested in collaborating on a distributed systems review next month.',
    website: '',
    formLoadedAtMs: 1_000_000,
    ...overrides,
  };
}

test('persists to database before sending email and updates email status after send', async () => {
  const callOrder: string[] = [];
  let statusUpdate: UpdateEnquiryEmailStatusInput | null = null;

  const res = await handleContactEnquirySubmission({
    body: validPayload(),
    ip: '198.51.100.10',
    userAgent: 'TestAgent/1.0\r\nInjected: bad',
    nowMs: 1_005_000,
    rateLimiter: new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
    persistFn: async (input) => {
      callOrder.push('persist');
      assert.equal(input.emailDispatchStatus, 'not_configured');
      return {
        configured: true,
        persisted: true,
        enquiryId: 'enq-123',
        createdAt: '2026-01-01T00:00:00.000Z',
      };
    },
    emailFn: async () => {
      callOrder.push('email');
      return { configured: true, sent: true, providerId: 'resend-456' };
    },
    updateEmailStatusFn: async (input) => {
      callOrder.push('updateEmailStatus');
      statusUpdate = input;
      return true;
    },
  });

  assert.deepEqual(callOrder, ['persist', 'email', 'updateEmailStatus']);
  assert.equal(res.httpStatus, 201);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.code, 'ENQUIRY_STORED');
  assert.equal(res.body.persisted, true);
  assert.equal(res.body.emailDispatched, true);
  assert.equal(res.body.emailStatus, 'sent');
  assert.deepEqual(statusUpdate, {
    enquiryId: 'enq-123',
    emailDispatchStatus: 'sent',
    emailProviderId: 'resend-456',
  });
});

test('returns 503 when database is unconfigured and never calls email relay', async () => {
  let emailCalled = false;

  const res = await handleContactEnquirySubmission({
    body: validPayload(),
    ip: '198.51.100.11',
    nowMs: 1_005_000,
    rateLimiter: new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
    persistFn: async () => ({ configured: false, persisted: false }),
    emailFn: async () => {
      emailCalled = true;
      return { configured: true, sent: true, providerId: 'should-not-run' };
    },
  });

  assert.equal(emailCalled, false);
  assert.equal(res.httpStatus, 503);
  assert.equal(res.body.code, 'BACKEND_UNCONFIGURED');
  assert.equal(res.body.persisted, false);
  assert.equal(res.body.emailDispatched, false);
});

test('returns sanitized 502 on database error without leaking raw details or sending email', async () => {
  let emailCalled = false;
  const loggedEvents: Array<{ event: string; detail: string }> = [];
  const rawDbSecret = 'password authentication failed for postgres://admin:supersecret@db.internal';

  const res = await handleContactEnquirySubmission({
    body: validPayload(),
    ip: '198.51.100.12',
    nowMs: 1_005_000,
    rateLimiter: new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
    persistFn: async () => ({
      configured: true,
      persisted: false,
      error: rawDbSecret,
    }),
    emailFn: async () => {
      emailCalled = true;
      return { configured: true, sent: true };
    },
    onInternalError: (event, detail) => loggedEvents.push({ event, detail }),
  });

  assert.equal(emailCalled, false);
  assert.equal(res.httpStatus, 502);
  assert.equal(res.body.code, 'DATABASE_ERROR');
  assert.equal(res.body.message.includes('supersecret'), false);
  assert.equal(res.body.message.includes('postgres://'), false);
  assert.equal(loggedEvents.length, 1);
  assert.equal(loggedEvents[0].event, 'contact_persist_failed');
  assert.equal(loggedEvents[0].detail, 'password authentication failed for [redacted-db-uri]');
  assert.equal(loggedEvents[0].detail.includes('supersecret'), false);
  assert.equal(loggedEvents[0].detail.includes('postgres://'), false);
});

test('still returns 201 and marks email status failed when relay fails after confirmed DB save', async () => {
  let statusUpdate: UpdateEnquiryEmailStatusInput | null = null;
  const loggedEvents: string[] = [];

  const res = await handleContactEnquirySubmission({
    body: validPayload(),
    ip: '198.51.100.13',
    nowMs: 1_005_000,
    rateLimiter: new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
    persistFn: async () => ({
      configured: true,
      persisted: true,
      enquiryId: 'enq-789',
      createdAt: '2026-01-01T00:00:00.000Z',
    }),
    emailFn: async () => ({
      configured: true,
      sent: false,
      error: 'Resend 503',
    }),
    updateEmailStatusFn: async (input) => {
      statusUpdate = input;
      return true;
    },
    onInternalError: (event) => loggedEvents.push(event),
  });

  assert.equal(res.httpStatus, 201);
  assert.equal(res.body.persisted, true);
  assert.equal(res.body.emailDispatched, false);
  assert.equal(res.body.emailStatus, 'failed');
  assert.deepEqual(statusUpdate, {
    enquiryId: 'enq-789',
    emailDispatchStatus: 'failed',
    emailProviderId: null,
  });
  assert.deepEqual(loggedEvents, ['contact_email_dispatch_failed']);
});

test('rejects invalid fields, honeypot, too-fast/future submissions, and high spam scores', async () => {
  const limiter = new SlidingWindowRateLimiter({ maxRequests: 10, windowMs: 60_000 });

  const invalidRes = await handleContactEnquirySubmission({
    body: { senderName: 'A', senderEmail: 'bad', topic: '', message: 'short' },
    ip: '198.51.100.20',
    rateLimiter: limiter,
  });
  assert.equal(invalidRes.httpStatus, 400);
  assert.equal(invalidRes.body.code, 'VALIDATION_ERROR');
  assert.ok(invalidRes.body.fieldErrors?.senderEmail);

  const honeypotRes = await handleContactEnquirySubmission({
    body: validPayload({ website: 'https://spam.example' }),
    ip: '198.51.100.20',
    nowMs: 1_005_000,
    rateLimiter: limiter,
  });
  assert.equal(honeypotRes.httpStatus, 400);
  assert.equal(honeypotRes.body.code, 'SPAM_REJECTED');

  const tooFastRes = await handleContactEnquirySubmission({
    body: validPayload({ formLoadedAtMs: 1_004_500 }),
    ip: '198.51.100.20',
    nowMs: 1_005_000,
    rateLimiter: limiter,
  });
  assert.equal(tooFastRes.httpStatus, 400);
  assert.equal(tooFastRes.body.code, 'SPAM_REJECTED');

  const futureTsRes = await handleContactEnquirySubmission({
    body: validPayload({ formLoadedAtMs: 1_200_000 }),
    ip: '198.51.100.20',
    nowMs: 1_005_000,
    rateLimiter: limiter,
  });
  assert.equal(futureTsRes.httpStatus, 400);
  assert.equal(futureTsRes.body.code, 'SPAM_REJECTED');

  const spamScoreRes = await handleContactEnquirySubmission({
    body: validPayload({
      message:
        'Guaranteed profit casino crypto giveaway https://a.test https://b.test https://c.test',
    }),
    ip: '198.51.100.20',
    nowMs: 1_005_000,
    rateLimiter: limiter,
  });
  assert.equal(spamScoreRes.httpStatus, 400);
  assert.equal(spamScoreRes.body.code, 'SPAM_REJECTED');
});

test('logs contact_email_status_update_failed after retry when email status update fails', async () => {
  const loggedEvents: string[] = [];
  let updateAttempts = 0;

  const res = await handleContactEnquirySubmission({
    body: validPayload(),
    ip: '198.51.100.30',
    nowMs: 1_005_000,
    rateLimiter: new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
    emailStatusRetryDelayMs: 0,
    persistFn: async () => ({
      configured: true,
      persisted: true,
      enquiryId: 'enq-status-fail',
      createdAt: '2026-01-01T00:00:00.000Z',
    }),
    emailFn: async () => ({
      configured: true,
      sent: true,
      providerId: 'resend-ok-1',
    }),
    updateEmailStatusFn: async () => {
      updateAttempts += 1;
      return false;
    },
    onInternalError: (event) => loggedEvents.push(event),
  });

  assert.equal(updateAttempts, 2);
  assert.equal(res.httpStatus, 201);
  assert.equal(res.body.persisted, true);
  assert.equal(res.body.emailDispatched, true);
  assert.equal(res.body.emailStatus, 'sent');
  assert.deepEqual(loggedEvents, ['contact_email_status_update_failed']);
});

test('verifyOwnerBearerToken distinguishes 401/403/503 reasons and enforces single active role=owner row', async () => {
  const originalFetch = globalThis.fetch;
  const env: NodeJS.ProcessEnv = {
    VITE_SUPABASE_URL: 'https://test-project.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'test-anon-key-placeholder-12345',
  };

  try {
    // Case 0: unconfigured environment
    const unconfigured = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.any.sig', {});
    assert.deepEqual(unconfigured, { authorized: false, reason: 'unconfigured' });

    // Case 1: invalid/expired token rejected by Supabase Auth (401)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: 'invalid JWT' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const invalidJwt = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.bad.sig', env);
    assert.deepEqual(invalidJwt, { authorized: false, reason: 'unauthenticated' });

    // Case 2: Supabase Auth 5xx outage returns unavailable (not unauthorized)
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: 'service unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const authDown = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.down.sig', env);
    assert.deepEqual(authDown, { authorized: false, reason: 'unavailable' });

    // Case 3: valid auth user, empty admin_users row (non-owner / inactive)
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-non-owner', email: 'visitor@example.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/admin_users')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const nonOwner = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.nonowner.sig', env);
    assert.deepEqual(nonOwner, { authorized: false, reason: 'unauthorized' });

    // Case 4: legacy role ('admin') rejected even if returned
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-legacy', email: 'legacy@example.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/admin_users')) {
        return new Response(
          JSON.stringify([{ user_id: 'user-legacy', email: 'legacy@example.com', role: 'admin', active: true }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const legacy = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.legacy.sig', env);
    assert.deepEqual(legacy, { authorized: false, reason: 'unauthorized' });

    // Case 5: admin_users query returns DB/RLS error -> unavailable (not normal non-owner denial)
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-err', email: 'err@example.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ message: 'permission denied' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const errored = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.errored.sig', env);
    assert.deepEqual(errored, { authorized: false, reason: 'unavailable' });

    // Case 6: more than one row returned -> unauthorized (fails closed)
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-owner', email: 'owner@example.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/admin_users')) {
        return new Response(
          JSON.stringify([
            { user_id: 'user-owner', email: 'owner@example.com', role: 'owner', active: true },
            { user_id: 'user-owner', email: 'owner2@example.com', role: 'owner', active: true },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const multi = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.multi.sig', env);
    assert.deepEqual(multi, { authorized: false, reason: 'unauthorized' });

    // Case 7: valid single active role='owner' row belonging to auth user
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: 'user-owner', email: 'owner@example.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/admin_users')) {
        return new Response(
          JSON.stringify([{ user_id: 'user-owner', email: 'owner@example.com', role: 'owner', active: true }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const owner = await verifyOwnerBearerToken('eyJhbGciOiJIUzI1NiJ9.owner.sig', env);
    assert.deepEqual(owner, {
      authorized: true,
      userId: 'user-owner',
      email: 'owner@example.com',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('isServerSupabaseConfigured rejects VITE_ fallback, anon/publishable keys, and malformed URLs', () => {
  const makeJwt = (role: string) =>
    `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signaturevalue123456`;

  const serviceJwt = makeJwt('service_role');
  const anonJwt = makeJwt('anon');

  // Rejects fallback to VITE_SUPABASE_URL when SUPABASE_URL is unset
  assert.equal(
    isServerSupabaseConfigured({
      VITE_SUPABASE_URL: 'https://test.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: serviceJwt,
    }),
    false
  );
  // Rejects anon JWT placed in SUPABASE_SERVICE_ROLE_KEY
  assert.equal(
    isServerSupabaseConfigured({
      SUPABASE_URL: 'https://test.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: anonJwt,
    }),
    false
  );
  // Rejects publishable key prefix
  assert.equal(
    isServerSupabaseConfigured({
      SUPABASE_URL: 'https://test.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_1234567890abcdef',
    }),
    false
  );
  // Rejects service key equal to public anon key
  assert.equal(
    isServerSupabaseConfigured({
      SUPABASE_URL: 'https://test.supabase.co',
      VITE_SUPABASE_ANON_KEY: serviceJwt,
      SUPABASE_SERVICE_ROLE_KEY: serviceJwt,
    }),
    false
  );
  // Rejects URL with subpath
  assert.equal(
    isServerSupabaseConfigured({
      SUPABASE_URL: 'https://test.supabase.co/rest/v1',
      SUPABASE_SERVICE_ROLE_KEY: serviceJwt,
    }),
    false
  );
  // Accepts explicit server URL + valid service-role JWT
  assert.equal(
    isServerSupabaseConfigured({
      SUPABASE_URL: 'https://test.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: serviceJwt,
    }),
    true
  );
  // Public config rejects secret key
  assert.equal(
    isPublicSupabaseConfigured({
      VITE_SUPABASE_URL: 'https://test.supabase.co',
      VITE_SUPABASE_ANON_KEY: serviceJwt,
    }),
    false
  );
  assert.equal(
    isPublicSupabaseConfigured({
      VITE_SUPABASE_URL: 'https://test.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'sb_secret_1234567890abcdef',
    }),
    false
  );
});

test('releases rate-limit slot when DB persist returns 502/503 so legitimate retry succeeds', async () => {
  const ipLimiter = new SlidingWindowRateLimiter({ maxRequests: 1, windowMs: 60_000 });
  const emailLimiter = new SlidingWindowRateLimiter({ maxRequests: 1, windowMs: 60_000 });
  const cache = new ContactIdempotencyCache();

  const first = await handleContactEnquirySubmission({
    body: validPayload({ idempotencyKey: 'retry-after-db-fail-0001' }),
    ip: '198.51.100.40',
    nowMs: 1_005_000,
    rateLimiter: ipLimiter,
    emailRateLimiter: emailLimiter,
    idempotencyCache: cache,
    persistFn: async () => ({ configured: true, persisted: false, error: 'transient outage' }),
    emailFn: async () => ({ configured: true, sent: true }),
  });
  assert.equal(first.httpStatus, 502);

  // Legitimate retry immediately succeeds without hitting 429 or replaying a cached 502
  const retry = await handleContactEnquirySubmission({
    body: validPayload({ idempotencyKey: 'retry-after-db-fail-0001' }),
    ip: '198.51.100.40',
    nowMs: 1_006_000,
    rateLimiter: ipLimiter,
    emailRateLimiter: emailLimiter,
    idempotencyCache: cache,
    persistFn: async () => ({ configured: true, persisted: true, enquiryId: 'e-retry' }),
    emailFn: async () => ({ configured: false, sent: false }),
  });
  assert.equal(retry.httpStatus, 201);
  assert.equal(retry.body.enquiryId, 'e-retry');
});

test('idempotency cache prevents duplicate DB records and duplicate emails on retries and concurrent calls', async () => {
  const cache = new ContactIdempotencyCache();
  const ipLimiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 });
  let dbInserts = 0;
  let emailSends = 0;

  const payload = validPayload({ idempotencyKey: 'idem-contact-key-000001' });

  const [a, b] = await Promise.all([
    handleContactEnquirySubmission({
      body: payload,
      ip: '198.51.100.50',
      nowMs: 1_005_000,
      rateLimiter: ipLimiter,
      idempotencyCache: cache,
      persistFn: async () => {
        dbInserts += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { configured: true, persisted: true, enquiryId: 'enq-once' };
      },
      emailFn: async () => {
        emailSends += 1;
        return { configured: true, sent: true, providerId: 'mail-once' };
      },
      updateEmailStatusFn: async () => true,
    }),
    handleContactEnquirySubmission({
      body: payload,
      ip: '198.51.100.50',
      nowMs: 1_005_000,
      rateLimiter: ipLimiter,
      idempotencyCache: cache,
      persistFn: async () => {
        dbInserts += 1;
        return { configured: true, persisted: true, enquiryId: 'enq-dup' };
      },
      emailFn: async () => {
        emailSends += 1;
        return { configured: true, sent: true, providerId: 'mail-dup' };
      },
      updateEmailStatusFn: async () => true,
    }),
  ]);

  assert.equal(dbInserts, 1);
  assert.equal(emailSends, 1);
  assert.equal(a.httpStatus, 201);
  assert.equal(b.httpStatus, 201);
  assert.equal(b.body.duplicate, true);
  assert.equal(b.body.enquiryId, 'enq-once');

  // Sequential retry returns cached 201 without calling DB or email again
  const retry = await handleContactEnquirySubmission({
    body: payload,
    ip: '198.51.100.50',
    nowMs: 1_008_000,
    rateLimiter: ipLimiter,
    idempotencyCache: cache,
    persistFn: async () => {
      dbInserts += 1;
      return { configured: true, persisted: true, enquiryId: 'enq-should-not-run' };
    },
    emailFn: async () => {
      emailSends += 1;
      return { configured: true, sent: true };
    },
  });
  assert.equal(dbInserts, 1);
  assert.equal(emailSends, 1);
  assert.equal(retry.body.duplicate, true);

  // Reusing the same idempotencyKey with a different payload must return HTTP 409
  const conflict = await handleContactEnquirySubmission({
    body: { ...payload, message: 'A completely different enquiry message body!' },
    ip: '198.51.100.50',
    nowMs: 1_009_000,
    rateLimiter: ipLimiter,
    idempotencyCache: cache,
    persistFn: async () => {
      dbInserts += 1;
      return { configured: true, persisted: true, enquiryId: 'enq-conflict-should-not-run' };
    },
    emailFn: async () => {
      emailSends += 1;
      return { configured: true, sent: true };
    },
  });
  assert.equal(conflict.httpStatus, 409);
  assert.equal(conflict.body.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(dbInserts, 1);
  assert.equal(emailSends, 1);
});

test('sanitizeServerLogDetail redacts emails, DB URIs, and bearer tokens', () => {
  const raw =
    'Failed for ada@example.com on postgres://user:secret@db.internal:5432/app with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def\r\nExtra';
  const cleaned = sanitizeServerLogDetail(raw);
  assert.equal(cleaned.includes('ada@example.com'), false);
  assert.equal(cleaned.includes('secret@db.internal'), false);
  assert.equal(cleaned.includes('eyJhbGciOiJIUzI1NiJ9'), false);
  assert.equal(cleaned.includes('[redacted-email]'), true);
  assert.equal(cleaned.includes('[redacted-db-uri]'), true);
  assert.equal(cleaned.includes('Bearer [redacted]'), true);
});
