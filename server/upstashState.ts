import crypto from 'node:crypto';
import type { ContactSubmissionResponse, RateLimitCheck } from './contactApi.ts';

export class UpstashUnavailableError extends Error {
  constructor(message = 'Distributed state service is unavailable.') {
    super(message);
    this.name = 'UpstashUnavailableError';
  }
}

export interface UpstashConfig {
  url: string;
  token: string;
}

export function resolveUpstashConfig(env: NodeJS.ProcessEnv = process.env): UpstashConfig | null {
  const rawUrl = (env.UPSTASH_REDIS_REST_URL ?? '').trim().replace(/\/+$/, '');
  const token = (env.UPSTASH_REDIS_REST_TOKEN ?? '').trim();

  if (!rawUrl || !token) return null;
  if (token.length < 16 || /YOUR_UPSTASH/i.test(token)) return null;
  if (/YOUR_UPSTASH/i.test(rawUrl)) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    if (parsed.pathname !== '/' && parsed.pathname !== '') return null;
    return { url: parsed.origin, token };
  } catch {
    return null;
  }
}

export function isUpstashRedisConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return resolveUpstashConfig(env) !== null;
}

export type FetchLike = typeof fetch;

export class UpstashRedisClient {
  private readonly url: string;
  private readonly token: string;
  private readonly fetchFn: FetchLike;
  private readonly timeoutMs: number;

  constructor(options: {
    url: string;
    token: string;
    fetchFn?: FetchLike;
    timeoutMs?: number;
  }) {
    this.url = options.url.replace(/\/+$/, '');
    this.token = options.token;
    this.fetchFn = options.fetchFn ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 2500;
  }

  async command<T = unknown>(args: Array<string | number>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(this.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(args),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new UpstashUnavailableError(`Upstash Redis responded with HTTP ${response.status}.`);
      }

      const payload = (await response.json()) as { result?: T; error?: string };
      if (!payload || typeof payload !== 'object') {
        throw new UpstashUnavailableError('Malformed Upstash Redis response.');
      }
      if (payload.error) {
        throw new UpstashUnavailableError('Upstash Redis command failed.');
      }

      return payload.result as T;
    } catch (err) {
      if (err instanceof UpstashUnavailableError) throw err;
      throw new UpstashUnavailableError('Unable to reach Upstash Redis.');
    } finally {
      clearTimeout(timer);
    }
  }
}

// Atomic sliding-window check + consume using a sorted set with unique members.
const RATE_LIMIT_CHECK_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local maxReq = tonumber(ARGV[3])
local member = ARGV[4]
local cutoff = now - window

redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)

if count >= maxReq then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestScore = tonumber(oldest[2]) or now
  local retryAfter = math.max(1, math.ceil((oldestScore + window - now) / 1000))
  redis.call('PEXPIRE', key, window)
  return {0, 0, retryAfter, ''}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
local remaining = math.max(0, maxReq - (count + 1))
return {1, remaining, 0, member}
`;

export interface DistributedRateLimitCheck extends RateLimitCheck {
  slotMember?: string;
}

export class UpstashSlidingWindowRateLimiter {
  private readonly redis: UpstashRedisClient;
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly keyPrefix: string;

  constructor(options: {
    redis: UpstashRedisClient;
    windowMs: number;
    maxRequests: number;
    keyPrefix: string;
  }) {
    this.redis = options.redis;
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.keyPrefix = options.keyPrefix;
  }

  private buildKey(key: string): string {
    return `jeycyn:rl:${this.keyPrefix}:${key}`;
  }

  async check(key: string, nowMs = Date.now()): Promise<DistributedRateLimitCheck> {
    const member = `${nowMs}:${crypto.randomUUID()}`;
    const result = await this.redis.command<unknown[]>([
      'EVAL',
      RATE_LIMIT_CHECK_LUA,
      1,
      this.buildKey(key),
      nowMs,
      this.windowMs,
      this.maxRequests,
      member,
    ]);

    if (!Array.isArray(result) || result.length < 4) {
      throw new UpstashUnavailableError('Unexpected rate-limit response from Upstash Redis.');
    }

    const allowed = Number(result[0]) === 1;
    const remaining = Number(result[1]) || 0;
    const retryAfterSeconds = Number(result[2]) || 0;
    const slotMember = typeof result[3] === 'string' && result[3] ? result[3] : undefined;

    return {
      allowed,
      remaining,
      retryAfterSeconds,
      slotMember,
    };
  }

  async release(key: string, slotMember?: string): Promise<void> {
    if (!slotMember) return;
    await this.redis.command(['ZREM', this.buildKey(key), slotMember]);
  }
}

// Atomic idempotency acquire:
// Returns {'acquired', lockToken} | {'hit', rawJson} | {'conflict'} | {'inflight'}.
const IDEMPOTENCY_ACQUIRE_LUA = `
local key = KEYS[1]
local payloadHash = ARGV[1]
local lockToken = ARGV[2]
local inflightTtlMs = tonumber(ARGV[3])

local existing = redis.call('GET', key)
if not existing then
  local record = cjson.encode({
    state = 'inflight',
    payloadHash = payloadHash,
    lockToken = lockToken
  })
  redis.call('SET', key, record, 'PX', inflightTtlMs)
  return {'acquired', lockToken}
end

local ok, parsed = pcall(cjson.decode, existing)
if not ok or type(parsed) ~= 'table' then
  return {'conflict', ''}
end

if parsed.payloadHash ~= payloadHash then
  return {'conflict', ''}
end

if parsed.state == 'completed' then
  return {'hit', existing}
end

return {'inflight', ''}
`;

const IDEMPOTENCY_COMMIT_LUA = `
local key = KEYS[1]
local lockToken = ARGV[1]
local record = ARGV[2]
local ttlMs = tonumber(ARGV[3])

local existing = redis.call('GET', key)
if not existing then
  return 0
end

local ok, parsed = pcall(cjson.decode, existing)
if not ok or type(parsed) ~= 'table' or parsed.lockToken ~= lockToken then
  return 0
end

redis.call('SET', key, record, 'PX', ttlMs)
return 1
`;

const IDEMPOTENCY_RELEASE_LUA = `
local key = KEYS[1]
local lockToken = ARGV[1]

local existing = redis.call('GET', key)
if not existing then
  return 0
end

local ok, parsed = pcall(cjson.decode, existing)
if not ok or type(parsed) ~= 'table' or parsed.lockToken ~= lockToken then
  return 0
end

return redis.call('DEL', key)
`;

export type IdempotencyAcquireResult<TResponse = ContactSubmissionResponse> =
  | { status: 'acquired'; lockToken: string }
  | { status: 'hit'; response: TResponse }
  | { status: 'conflict' }
  | { status: 'inflight' };

export type IdempotencyWaitResult<TResponse = ContactSubmissionResponse> =
  | { status: 'hit'; response: TResponse }
  | { status: 'conflict' }
  | { status: 'released' }
  | { status: 'timeout' };

interface StoredIdempotencyRecord<TResponse = ContactSubmissionResponse> {
  state: 'inflight' | 'completed';
  payloadHash: string;
  lockToken?: string;
  response?: TResponse;
}

export class UpstashIdempotencyStore<TResponse = ContactSubmissionResponse> {
  private readonly redis: UpstashRedisClient;
  private readonly ttlMs: number;
  private readonly inFlightTtlMs: number;

  constructor(options: {
    redis: UpstashRedisClient;
    ttlMs?: number;
    inFlightTtlMs?: number;
  }) {
    this.redis = options.redis;
    this.ttlMs = options.ttlMs ?? 15 * 60 * 1000;
    this.inFlightTtlMs = options.inFlightTtlMs ?? 60 * 1000;
  }

  private buildKey(key: string): string {
    return `jeycyn:idem:${key}`;
  }

  async acquire(key: string, payloadHash: string): Promise<IdempotencyAcquireResult<TResponse>> {
    const lockToken = crypto.randomUUID();
    const result = await this.redis.command<unknown[]>([
      'EVAL',
      IDEMPOTENCY_ACQUIRE_LUA,
      1,
      this.buildKey(key),
      payloadHash,
      lockToken,
      this.inFlightTtlMs,
    ]);

    if (!Array.isArray(result) || typeof result[0] !== 'string') {
      throw new UpstashUnavailableError('Unexpected idempotency response from Upstash Redis.');
    }

    const status = result[0];
    if (status === 'acquired') {
      return { status: 'acquired', lockToken };
    }
    if (status === 'conflict') {
      return { status: 'conflict' };
    }
    if (status === 'inflight') {
      return { status: 'inflight' };
    }
    if (status === 'hit' && typeof result[1] === 'string') {
      const parsed = JSON.parse(result[1]) as StoredIdempotencyRecord<TResponse>;
      if (parsed.response) {
        return { status: 'hit', response: parsed.response };
      }
    }

    throw new UpstashUnavailableError('Malformed idempotency record in Upstash Redis.');
  }

  async waitForCompletion(
    key: string,
    payloadHash: string,
    options?: { maxWaitMs?: number; pollIntervalMs?: number }
  ): Promise<IdempotencyWaitResult<TResponse>> {
    const maxWaitMs = options?.maxWaitMs ?? 3500;
    const pollIntervalMs = options?.pollIntervalMs ?? 150;
    const deadline = Date.now() + maxWaitMs;

    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      const raw = await this.redis.command<string | null>(['GET', this.buildKey(key)]);
      if (!raw) {
        return { status: 'released' };
      }

      let parsed: StoredIdempotencyRecord<TResponse>;
      try {
        parsed = JSON.parse(raw) as StoredIdempotencyRecord<TResponse>;
      } catch {
        return { status: 'conflict' };
      }

      if (parsed.payloadHash !== payloadHash) {
        return { status: 'conflict' };
      }
      if (parsed.state === 'completed' && parsed.response) {
        return { status: 'hit', response: parsed.response };
      }
    }

    return { status: 'timeout' };
  }

  async commit(
    key: string,
    payloadHash: string,
    lockToken: string,
    response: TResponse
  ): Promise<boolean> {
    const record: StoredIdempotencyRecord<TResponse> = {
      state: 'completed',
      payloadHash,
      response,
    };
    const committed = await this.redis.command<number>([
      'EVAL',
      IDEMPOTENCY_COMMIT_LUA,
      1,
      this.buildKey(key),
      lockToken,
      JSON.stringify(record),
      this.ttlMs,
    ]);
    return Number(committed) === 1;
  }

  async release(key: string, lockToken: string): Promise<void> {
    await this.redis.command([
      'EVAL',
      IDEMPOTENCY_RELEASE_LUA,
      1,
      this.buildKey(key),
      lockToken,
    ]);
  }
}

export interface UpstashContactGuards {
  ipLimiter: UpstashSlidingWindowRateLimiter;
  emailLimiter: UpstashSlidingWindowRateLimiter;
  globalEmailLimiter: UpstashSlidingWindowRateLimiter;
  idempotencyStore: UpstashIdempotencyStore;
}

export function createUpstashContactGuards(options: {
  env?: NodeJS.ProcessEnv;
  fetchFn?: FetchLike;
  timeoutMs?: number;
}): UpstashContactGuards | null {
  const config = resolveUpstashConfig(options.env ?? process.env);
  if (!config) return null;

  const redis = new UpstashRedisClient({
    url: config.url,
    token: config.token,
    fetchFn: options.fetchFn,
    timeoutMs: options.timeoutMs,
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
}

export interface UpstashReviewGuards<TResponse = { httpStatus: number; body: Record<string, unknown> }> {
  ipLimiter: UpstashSlidingWindowRateLimiter;
  globalLimiter: UpstashSlidingWindowRateLimiter;
  idempotencyStore: UpstashIdempotencyStore<TResponse>;
}

export function createUpstashReviewGuards<
  TResponse = { httpStatus: number; body: Record<string, unknown> },
>(options: {
  env?: NodeJS.ProcessEnv;
  fetchFn?: FetchLike;
  timeoutMs?: number;
}): UpstashReviewGuards<TResponse> | null {
  const config = resolveUpstashConfig(options.env ?? process.env);
  if (!config) return null;

  const redis = new UpstashRedisClient({
    url: config.url,
    token: config.token,
    fetchFn: options.fetchFn,
    timeoutMs: options.timeoutMs,
  });

  const windowMs = 15 * 60 * 1000;
  return {
    ipLimiter: new UpstashSlidingWindowRateLimiter({
      redis,
      windowMs,
      maxRequests: 3,
      keyPrefix: 'review-ip',
    }),
    globalLimiter: new UpstashSlidingWindowRateLimiter({
      redis,
      windowMs,
      maxRequests: 30,
      keyPrefix: 'review-global',
    }),
    idempotencyStore: new UpstashIdempotencyStore<TResponse>({
      redis,
      ttlMs: windowMs,
      inFlightTtlMs: 60 * 1000,
    }),
  };
}
