import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  SlidingWindowRateLimiter,
  extractBearerToken,
  handleContactEnquirySubmission,
  handleDirectResendContactSubmission,
  inspectContactSubmission,
  isAllowedRequestOrigin,
  isEmailRelayConfigured,
  isPublicSupabaseConfigured,
  isServerSupabaseConfigured,
  normalizeConfiguredAppUrl,
  normalizeContactRequestBody,
  sanitizeServerLogDetail,
  verifyOwnerBearerToken,
  type ContactSubmissionResponse,
  type OwnerVerificationResult,
} from './contactApi.ts';
import {
  UpstashUnavailableError,
  createUpstashContactGuards,
  createUpstashReviewGuards,
  type UpstashContactGuards,
  type UpstashReviewGuards,
  type UpstashSlidingWindowRateLimiter,
} from './upstashState.ts';
import {
  handlePublicReviewSubmission,
  inspectReviewSubmission,
  type ReviewSubmissionResponse,
} from './reviewsApi.ts';

export const MAX_CONTACT_BODY_BYTES = 32 * 1024;

export interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
}

export interface VercelLikeResponse extends ServerResponse {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
}

function getHeaderValue(
  req: VercelLikeRequest,
  name: string
): string | undefined {
  const value = req.headers[name.toLowerCase()];
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'string') {
    return value[0];
  }
  return undefined;
}

function structuredLog(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    scope: 'vercel-api',
    event,
    ...(meta ? { meta } : {}),
  };
  if (level === 'error') {
    console.error(JSON.stringify(payload));
  } else {
    console.info(JSON.stringify(payload));
  }
}

export function applyApiSecurityHeaders(
  req: VercelLikeRequest,
  res: VercelLikeResponse,
  env: NodeJS.ProcessEnv = process.env
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'no-store');

  if (env.NODE_ENV === 'production' || env.VERCEL === '1') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const allowedOrigin = normalizeConfiguredAppUrl(env.CORS_ALLOWED_ORIGIN);
  const requestOrigin = getHeaderValue(req, 'origin');
  if (allowedOrigin && requestOrigin === allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
}

export function sendJson(
  res: VercelLikeResponse,
  statusCode: number,
  payload: unknown
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const statusRes = res.status(statusCode);
    if (typeof statusRes.json === 'function') {
      statusRes.json(payload);
      return;
    }
  }
  res.end(JSON.stringify(payload));
}

function sendMethodNotAllowed(res: VercelLikeResponse, allow: string): void {
  res.setHeader('Allow', allow);
  sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
}

function normalizeIpCandidate(raw: string | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim();
  if (!first) return null;
  const stripped = first.startsWith('::ffff:') ? first.slice(7) : first;
  if (stripped.length > 64 || !/^[a-fA-F0-9:.]+$/.test(stripped)) return null;
  return stripped;
}

/**
 * Extract client IP using Vercel's edge-sanitised header only.
 * Outside Vercel, ignores caller-supplied forwarding headers to prevent spoofing.
 */
export function extractTrustedClientIp(
  req: VercelLikeRequest,
  env: NodeJS.ProcessEnv = process.env
): string {
  const vercelForwarded = normalizeIpCandidate(getHeaderValue(req, 'x-vercel-forwarded-for'));
  if (vercelForwarded) return vercelForwarded;

  if (env.VERCEL === '1') {
    const realIp = normalizeIpCandidate(getHeaderValue(req, 'x-real-ip'));
    if (realIp) return realIp;
    const forwarded = normalizeIpCandidate(getHeaderValue(req, 'x-forwarded-for'));
    if (forwarded) return forwarded;
  }

  return normalizeIpCandidate(req.socket?.remoteAddress) ?? 'unknown';
}

export type BodyReadResult =
  | { ok: true; body: unknown }
  | { ok: false; status: 400 | 413; error: string };

export async function readJsonBodyWithLimit(
  req: VercelLikeRequest,
  maxBytes = MAX_CONTACT_BODY_BYTES
): Promise<BodyReadResult> {
  const contentLengthHeader = getHeaderValue(req, 'content-length');
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader.trim())) {
    if (Number.parseInt(contentLengthHeader.trim(), 10) > maxBytes) {
      return { ok: false, status: 413, error: 'Request payload exceeds 32 KB limit.' };
    }
  }

  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > maxBytes) {
        return { ok: false, status: 413, error: 'Request payload exceeds 32 KB limit.' };
      }
      try {
        return { ok: true, body: JSON.parse(req.body.toString('utf8')) };
      } catch {
        return { ok: false, status: 400, error: 'Invalid JSON request body.' };
      }
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        return { ok: false, status: 413, error: 'Request payload exceeds 32 KB limit.' };
      }
      try {
        return { ok: true, body: JSON.parse(req.body) };
      } catch {
        return { ok: false, status: 400, error: 'Invalid JSON request body.' };
      }
    }
    if (typeof req.body === 'object' && req.body !== null) {
      const serialized = JSON.stringify(req.body);
      if (Buffer.byteLength(serialized, 'utf8') > maxBytes) {
        return { ok: false, status: 413, error: 'Request payload exceeds 32 KB limit.' };
      }
      return { ok: true, body: req.body };
    }
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }

  return await new Promise<BodyReadResult>((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (result: BodyReadResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
      totalBytes += buf.byteLength;
      if (totalBytes > maxBytes) {
        req.resume();
        finish({ ok: false, status: 413, error: 'Request payload exceeds 32 KB limit.' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        finish({ ok: false, status: 400, error: 'Request body is required.' });
        return;
      }
      try {
        finish({ ok: true, body: JSON.parse(raw) });
      } catch {
        finish({ ok: false, status: 400, error: 'Invalid JSON request body.' });
      }
    });

    req.on('error', () => {
      finish({ ok: false, status: 400, error: 'Failed to read request body.' });
    });
  });
}

export function buildHealthEndpointHandler(env: NodeJS.ProcessEnv = process.env) {
  return (req: VercelLikeRequest, res: VercelLikeResponse): void => {
    applyApiSecurityHeaders(req, res, env);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendMethodNotAllowed(res, 'GET, HEAD, OPTIONS');
      return;
    }
    sendJson(res, 200, {
      ok: true,
      timestamp: new Date().toISOString(),
    });
  };
}

export function buildAdminStatusEndpointHandler(deps?: {
  env?: NodeJS.ProcessEnv;
  verifyFn?: (token: string, env: NodeJS.ProcessEnv) => Promise<OwnerVerificationResult>;
}) {
  return async (req: VercelLikeRequest, res: VercelLikeResponse): Promise<void> => {
    const env = deps?.env ?? process.env;
    const verifyFn = deps?.verifyFn ?? verifyOwnerBearerToken;

    applyApiSecurityHeaders(req, res, env);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== 'GET') {
      sendMethodNotAllowed(res, 'GET, OPTIONS');
      return;
    }

    const token = extractBearerToken(getHeaderValue(req, 'authorization'));
    if (!token) {
      sendJson(res, 401, { ok: false, error: 'Authentication required.' });
      return;
    }

    try {
      const verification = await verifyFn(token, env);
      if (!verification.authorized) {
        if (verification.reason === 'unauthenticated') {
          sendJson(res, 401, { ok: false, error: 'Invalid or expired authentication token.' });
          return;
        }
        if (verification.reason === 'unconfigured' || verification.reason === 'unavailable') {
          sendJson(res, 503, {
            ok: false,
            error: 'Authorization service is temporarily unavailable.',
          });
          return;
        }
        sendJson(res, 403, { ok: false, error: 'Owner authorization required.' });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        environment: env.NODE_ENV === 'production' || env.VERCEL === '1' ? 'production' : 'development',
        ownerAuthorizationVerified: true,
        adminUsersVerified: true,
        appUrlConfigured: Boolean(normalizeConfiguredAppUrl(env.APP_URL)),
        publicSupabaseConfigured: isPublicSupabaseConfigured(env),
        serverDbPersistenceConfigured: isServerSupabaseConfigured(env),
        emailRelayConfigured: isEmailRelayConfigured(env),
      });
    } catch (err) {
      structuredLog('error', 'admin_status_exception', {
        message: sanitizeServerLogDetail(
          err instanceof Error ? err.message : 'Unexpected server error'
        ),
      });
      sendJson(res, 503, {
        ok: false,
        error: 'Authorization service is temporarily unavailable.',
      });
    }
  };
}

function sendRateLimited(
  res: VercelLikeResponse,
  message: string,
  retryAfterSeconds: number
): void {
  res.setHeader('Retry-After', String(retryAfterSeconds));
  sendJson(res, 429, {
    ok: false,
    code: 'RATE_LIMITED',
    message,
    error: message,
    persisted: false,
    emailDispatched: false,
    emailStatus: 'not_configured',
    retryAfterSeconds,
  });
}

function sendIdempotencyConflict(res: VercelLikeResponse, message: string): void {
  sendJson(res, 409, {
    ok: false,
    code: 'IDEMPOTENCY_CONFLICT',
    message,
    error: message,
    persisted: false,
    emailDispatched: false,
    emailStatus: 'not_configured',
  });
}

function sendServiceUnavailable(res: VercelLikeResponse, message: string): void {
  sendJson(res, 503, {
    ok: false,
    code: 'BACKEND_UNCONFIGURED',
    message,
    error: message,
    persisted: false,
    emailDispatched: false,
    emailStatus: 'not_configured',
  });
}

export function buildContactEndpointHandler(deps?: {
  env?: NodeJS.ProcessEnv;
  createGuardsFn?: (env: NodeJS.ProcessEnv) => UpstashContactGuards | null;
  submitDbFn?: typeof handleContactEnquirySubmission;
  submitDirectFn?: typeof handleDirectResendContactSubmission;
  waitOptions?: { maxWaitMs?: number; pollIntervalMs?: number };
  nowFn?: () => number;
}) {
  return async (req: VercelLikeRequest, res: VercelLikeResponse): Promise<void> => {
    const env = deps?.env ?? process.env;
    const isProduction = env.NODE_ENV === 'production' || env.VERCEL === '1';
    const nowFn = deps?.nowFn ?? Date.now;
    const createGuards =
      deps?.createGuardsFn ?? ((runtimeEnv) => createUpstashContactGuards({ env: runtimeEnv }));

    applyApiSecurityHeaders(req, res, env);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== 'POST') {
      sendMethodNotAllowed(res, 'POST, OPTIONS');
      return;
    }

    const originAllowed = isAllowedRequestOrigin({
      origin: getHeaderValue(req, 'origin'),
      appUrl: env.APP_URL,
      corsAllowedOrigin: env.CORS_ALLOWED_ORIGIN,
      requestHost: getHeaderValue(req, 'host'),
      isProduction,
    });
    if (!originAllowed) {
      structuredLog('warn', 'contact_origin_rejected', {
        hasOrigin: Boolean(getHeaderValue(req, 'origin')),
      });
      sendJson(res, 403, {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Cross-origin enquiry submission is not permitted.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      });
      return;
    }

    const bodyResult = await readJsonBodyWithLimit(req, MAX_CONTACT_BODY_BYTES);
    if (!bodyResult.ok) {
      sendJson(res, bodyResult.status, {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: bodyResult.error,
        error: bodyResult.error,
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      });
      return;
    }

    const clientIp = extractTrustedClientIp(req, env);
    const normalizedBody = normalizeContactRequestBody(bodyResult.body);
    const nowMs = nowFn();

    // Validate payload, honeypot, submission velocity, and spam score before touching Redis.
    const precheck = inspectContactSubmission(normalizedBody, clientIp, nowMs);
    if (!precheck.ok) {
      sendJson(res, precheck.response.httpStatus, precheck.response.body);
      return;
    }

    // Fail closed if Upstash Redis is not configured — never fall back to process-local Maps.
    const guards = createGuards(env);
    if (!guards) {
      structuredLog('error', 'upstash_redis_unconfigured');
      sendServiceUnavailable(
        res,
        'The enquiry service is temporarily unavailable. Please try again later.'
      );
      return;
    }

    const consumedSlots: Array<{
      limiter: UpstashSlidingWindowRateLimiter;
      key: string;
      member?: string;
    }> = [];
    let lockToken: string | null = null;

    const releaseRateSlots = async () => {
      for (const slot of consumedSlots) {
        try {
          await slot.limiter.release(slot.key, slot.member);
        } catch {
          // Best-effort rollback only; Redis TTL ensures eventual expiry.
        }
      }
    };

    const releaseLock = async () => {
      if (!lockToken) return;
      const tokenToRelease = lockToken;
      lockToken = null;
      try {
        await guards.idempotencyStore.release(precheck.idempotencyKey, tokenToRelease);
      } catch {
        // Best-effort release; 60s lease TTL prevents permanent locks.
      }
    };

    try {
      // 1. Atomic distributed idempotency check/lock acquisition.
      const acquireResult = await guards.idempotencyStore.acquire(
        precheck.idempotencyKey,
        precheck.payloadHash
      );

      if (acquireResult.status === 'conflict') {
        sendIdempotencyConflict(
          res,
          'This submission key was already used for a different enquiry. Please try again.'
        );
        return;
      }

      if (acquireResult.status === 'hit') {
        sendJson(res, acquireResult.response.httpStatus, {
          ...acquireResult.response.body,
          duplicate: true,
        });
        return;
      }

      if (acquireResult.status === 'inflight') {
        const waited = await guards.idempotencyStore.waitForCompletion(
          precheck.idempotencyKey,
          precheck.payloadHash,
          deps?.waitOptions
        );
        if (waited.status === 'hit') {
          sendJson(res, waited.response.httpStatus, {
            ...waited.response.body,
            duplicate: true,
          });
          return;
        }
        sendIdempotencyConflict(
          res,
          'An identical enquiry submission is already in progress. Please wait a moment and try again.'
        );
        return;
      }

      lockToken = acquireResult.lockToken;

      // 2. Atomic distributed sliding-window rate limits (exact existing policies).
      const ipLimit = await guards.ipLimiter.check(precheck.ipHash, nowMs);
      if (!ipLimit.allowed) {
        await releaseLock();
        sendRateLimited(
          res,
          `Too many enquiries submitted recently. Please wait ${ipLimit.retryAfterSeconds}s before trying again.`,
          ipLimit.retryAfterSeconds
        );
        return;
      }
      consumedSlots.push({
        limiter: guards.ipLimiter,
        key: precheck.ipHash,
        member: ipLimit.slotMember,
      });

      const emailLimit = await guards.emailLimiter.check(precheck.compositeEmailKey, nowMs);
      if (!emailLimit.allowed) {
        await releaseRateSlots();
        await releaseLock();
        sendRateLimited(
          res,
          `Too many enquiries submitted for this email recently. Please wait ${emailLimit.retryAfterSeconds}s before trying again.`,
          emailLimit.retryAfterSeconds
        );
        return;
      }
      consumedSlots.push({
        limiter: guards.emailLimiter,
        key: precheck.compositeEmailKey,
        member: emailLimit.slotMember,
      });

      const globalLimit = await guards.globalEmailLimiter.check(precheck.emailHash, nowMs);
      if (!globalLimit.allowed) {
        await releaseRateSlots();
        await releaseLock();
        sendRateLimited(
          res,
          `Too many enquiries submitted for this email recently. Please wait ${globalLimit.retryAfterSeconds}s before trying again.`,
          globalLimit.retryAfterSeconds
        );
        return;
      }
      consumedSlots.push({
        limiter: guards.globalEmailLimiter,
        key: precheck.emailHash,
        member: globalLimit.slotMember,
      });

      // 3. Delegate directly to existing business-logic handlers (throwaway local limiter
      //    so Redis remains the single authoritative rate-limit and idempotency gate).
      const passThroughLimiter = new SlidingWindowRateLimiter({ maxRequests: 1 });
      const useDatabaseFlow = isServerSupabaseConfigured(env);
      const submitDb = deps?.submitDbFn ?? handleContactEnquirySubmission;
      const submitDirect = deps?.submitDirectFn ?? handleDirectResendContactSubmission;

      const result: ContactSubmissionResponse = useDatabaseFlow
        ? await submitDb({
            body: normalizedBody,
            ip: clientIp,
            userAgent: getHeaderValue(req, 'user-agent') ?? '',
            nowMs,
            rateLimiter: passThroughLimiter,
            onInternalError: (event, detail) => {
              structuredLog('error', event, { detail: sanitizeServerLogDetail(detail) });
            },
          })
        : await submitDirect({
            body: normalizedBody,
            ip: clientIp,
            nowMs,
            rateLimiter: passThroughLimiter,
            onInternalError: (event, detail) => {
              structuredLog('error', event, { detail: sanitizeServerLogDetail(detail) });
            },
          });

      const isCompletedSuccess =
        (result.httpStatus === 201 && result.body.persisted) ||
        (result.httpStatus === 200 && result.body.ok);

      if (isCompletedSuccess) {
        await guards.idempotencyStore.commit(
          precheck.idempotencyKey,
          precheck.payloadHash,
          lockToken,
          result
        );
        lockToken = null;
      } else {
        await releaseRateSlots();
        await releaseLock();
      }

      if (result.body.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.body.retryAfterSeconds));
      }

      structuredLog(result.body.ok ? 'info' : 'warn', 'contact_enquiry_processed', {
        code: result.body.code,
        status: result.httpStatus,
        persisted: result.body.persisted,
        emailStatus: result.body.emailStatus,
      });

      sendJson(res, result.httpStatus, result.body);
    } catch (err) {
      await releaseRateSlots();
      await releaseLock();

      if (err instanceof UpstashUnavailableError) {
        structuredLog('error', 'upstash_redis_unavailable', {
          message: sanitizeServerLogDetail(err.message),
        });
        sendServiceUnavailable(
          res,
          'The enquiry service is temporarily unavailable. Please try again later.'
        );
        return;
      }

      structuredLog('error', 'contact_enquiry_exception', {
        message: sanitizeServerLogDetail(
          err instanceof Error ? err.message : 'Unexpected server error'
        ),
      });
      sendJson(res, 500, {
        ok: false,
        code: 'DATABASE_ERROR',
        message: 'Unexpected server error while processing enquiry.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      });
    }
  };
}

export function buildReviewEndpointHandler(deps?: {
  env?: NodeJS.ProcessEnv;
  createGuardsFn?: (
    env: NodeJS.ProcessEnv
  ) => UpstashReviewGuards<ReviewSubmissionResponse> | null;
  submitReviewFn?: typeof handlePublicReviewSubmission;
  waitOptions?: { maxWaitMs?: number; pollIntervalMs?: number };
  nowFn?: () => number;
}) {
  return async (req: VercelLikeRequest, res: VercelLikeResponse): Promise<void> => {
    const env = deps?.env ?? process.env;
    const isProduction = env.NODE_ENV === 'production' || env.VERCEL === '1';
    const nowFn = deps?.nowFn ?? Date.now;
    const createGuards =
      deps?.createGuardsFn ??
      ((runtimeEnv) => createUpstashReviewGuards<ReviewSubmissionResponse>({ env: runtimeEnv }));

    applyApiSecurityHeaders(req, res, env);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== 'POST') {
      sendMethodNotAllowed(res, 'POST, OPTIONS');
      return;
    }

    const originAllowed = isAllowedRequestOrigin({
      origin: getHeaderValue(req, 'origin'),
      appUrl: env.APP_URL,
      corsAllowedOrigin: env.CORS_ALLOWED_ORIGIN,
      requestHost: getHeaderValue(req, 'host'),
      isProduction,
    });
    if (!originAllowed) {
      structuredLog('warn', 'review_origin_rejected', {
        hasOrigin: Boolean(getHeaderValue(req, 'origin')),
      });
      sendJson(res, 403, {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Cross-origin review submission is not permitted.',
      });
      return;
    }

    const bodyResult = await readJsonBodyWithLimit(req, MAX_CONTACT_BODY_BYTES);
    if (!bodyResult.ok) {
      sendJson(res, bodyResult.status, {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: bodyResult.error,
      });
      return;
    }

    const clientIp = extractTrustedClientIp(req, env);
    const nowMs = nowFn();

    // Validate fields, mandatory consent, honeypot, velocity, and spam score before Redis.
    const precheck = inspectReviewSubmission(bodyResult.body, clientIp, nowMs);
    if (!precheck.ok) {
      sendJson(res, precheck.response.httpStatus, precheck.response.body);
      return;
    }

    // Fail closed if Upstash Redis is not configured — never fall back to process-local Maps.
    const guards = createGuards(env);
    if (!guards) {
      structuredLog('error', 'review_upstash_redis_unconfigured');
      sendJson(res, 503, {
        ok: false,
        code: 'BACKEND_UNCONFIGURED',
        message: 'The review submission service is temporarily unavailable.',
      });
      return;
    }

    const consumedSlots: Array<{
      limiter: UpstashSlidingWindowRateLimiter;
      key: string;
      member?: string;
    }> = [];
    let lockToken: string | null = null;

    const releaseRateSlots = async () => {
      for (const slot of consumedSlots) {
        try {
          await slot.limiter.release(slot.key, slot.member);
        } catch {
          // Best-effort rollback; TTL expires slots automatically.
        }
      }
    };

    const releaseLock = async () => {
      if (!lockToken) return;
      const tokenToRelease = lockToken;
      lockToken = null;
      try {
        await guards.idempotencyStore.release(precheck.idempotencyKey, tokenToRelease);
      } catch {
        // Best-effort release; 60s lease TTL prevents permanent locks.
      }
    };

    try {
      const acquireResult = await guards.idempotencyStore.acquire(
        precheck.idempotencyKey,
        precheck.payloadHash
      );

      if (acquireResult.status === 'conflict') {
        sendJson(res, 409, {
          ok: false,
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'This submission key was already used for a different review.',
        });
        return;
      }

      if (acquireResult.status === 'hit') {
        sendJson(res, acquireResult.response.httpStatus, {
          ...acquireResult.response.body,
          duplicate: true,
        });
        return;
      }

      if (acquireResult.status === 'inflight') {
        const waited = await guards.idempotencyStore.waitForCompletion(
          precheck.idempotencyKey,
          precheck.payloadHash,
          deps?.waitOptions
        );
        if (waited.status === 'hit') {
          sendJson(res, waited.response.httpStatus, {
            ...waited.response.body,
            duplicate: true,
          });
          return;
        }
        sendJson(res, 409, {
          ok: false,
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'An identical review submission is already in progress.',
        });
        return;
      }

      lockToken = acquireResult.lockToken;

      const ipLimit = await guards.ipLimiter.check(precheck.ipHash, nowMs);
      if (!ipLimit.allowed) {
        await releaseLock();
        res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
        sendJson(res, 429, {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many review submissions recently. Please wait ${ipLimit.retryAfterSeconds}s and try again.`,
          retryAfterSeconds: ipLimit.retryAfterSeconds,
        });
        return;
      }
      consumedSlots.push({
        limiter: guards.ipLimiter,
        key: precheck.ipHash,
        member: ipLimit.slotMember,
      });

      const globalLimit = await guards.globalLimiter.check('reviews-global', nowMs);
      if (!globalLimit.allowed) {
        await releaseRateSlots();
        await releaseLock();
        res.setHeader('Retry-After', String(globalLimit.retryAfterSeconds));
        sendJson(res, 429, {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many review submissions recently. Please wait ${globalLimit.retryAfterSeconds}s and try again.`,
          retryAfterSeconds: globalLimit.retryAfterSeconds,
        });
        return;
      }
      consumedSlots.push({
        limiter: guards.globalLimiter,
        key: 'reviews-global',
        member: globalLimit.slotMember,
      });

      const submitReview = deps?.submitReviewFn ?? handlePublicReviewSubmission;
      const result = await submitReview({
        body: bodyResult.body,
        ip: clientIp,
        nowMs,
        env,
        onInternalError: (event, detail) => {
          structuredLog('error', event, { detail: sanitizeServerLogDetail(detail) });
        },
      });

      if (result.httpStatus === 201 && result.body.ok) {
        await guards.idempotencyStore.commit(
          precheck.idempotencyKey,
          precheck.payloadHash,
          lockToken,
          result
        );
        lockToken = null;
      } else {
        await releaseRateSlots();
        await releaseLock();
      }

      if (result.body.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.body.retryAfterSeconds));
      }

      structuredLog(result.body.ok ? 'info' : 'warn', 'public_review_processed', {
        code: result.body.code,
        status: result.httpStatus,
      });

      sendJson(res, result.httpStatus, result.body);
    } catch (err) {
      await releaseRateSlots();
      await releaseLock();

      if (err instanceof UpstashUnavailableError) {
        structuredLog('error', 'review_upstash_redis_unavailable', {
          message: sanitizeServerLogDetail(err.message),
        });
        sendJson(res, 503, {
          ok: false,
          code: 'BACKEND_UNCONFIGURED',
          message: 'The review submission service is temporarily unavailable.',
        });
        return;
      }

      structuredLog('error', 'public_review_exception', {
        message: sanitizeServerLogDetail(
          err instanceof Error ? err.message : 'Unexpected server error'
        ),
      });
      sendJson(res, 500, {
        ok: false,
        code: 'DATABASE_ERROR',
        message: 'Unexpected server error while processing review.',
      });
    }
  };
}
