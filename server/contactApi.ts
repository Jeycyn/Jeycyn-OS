import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { contactEnquirySubmissionSchema } from '../src/cms/validation.ts';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeResendEnvValue(raw: string | undefined): string {
  let value = (raw || '').trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export function resolveResendConfig(env: NodeJS.ProcessEnv = process.env): {
  apiKey: string;
  toEmail: string;
  fromEmail: string;
} {
  const apiKey = normalizeResendEnvValue(env.RESEND_API_KEY);
  const toEmail =
    normalizeResendEnvValue(env.CONTACT_TO_EMAIL) ||
    normalizeResendEnvValue(env.CONTACT_NOTIFY_EMAIL) ||
    'jeffjeycyn@gmail.com';
  const fromEmail =
    normalizeResendEnvValue(env.RESEND_FROM_EMAIL) ||
    normalizeResendEnvValue(env.CONTACT_FROM_EMAIL) ||
    'onboarding@resend.dev';
  return { apiKey, toEmail, fromEmail };
}

/**
 * Accepts either { name, email, topic, message } or legacy { senderName, senderEmail, topic, message }.
 */
export function normalizeContactRequestBody(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const record = body as Record<string, unknown>;
  return {
    ...record,
    senderName:
      typeof record.senderName === 'string'
        ? record.senderName
        : typeof record.name === 'string'
          ? record.name
          : '',
    senderEmail:
      typeof record.senderEmail === 'string'
        ? record.senderEmail
        : typeof record.email === 'string'
          ? record.email
          : '',
  };
}

export interface RateLimitCheck {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  slotTimestamp?: number;
}

export class SlidingWindowRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly buckets = new Map<string, number[]>();
  private lastSweepMs = 0;
  private static readonly MAX_TRACKED_KEYS = 10_000;

  constructor(options?: { windowMs?: number; maxRequests?: number }) {
    this.windowMs = options?.windowMs ?? 15 * 60 * 1000;
    this.maxRequests = options?.maxRequests ?? 5;
  }

  /** Drop keys whose timestamps have all expired so the Map cannot grow without bound. */
  private sweep(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    const overCapacity = this.buckets.size >= SlidingWindowRateLimiter.MAX_TRACKED_KEYS;
    if (!overCapacity && nowMs - this.lastSweepMs < this.windowMs) return;
    this.lastSweepMs = nowMs;
    for (const [k, stamps] of this.buckets) {
      const last = stamps[stamps.length - 1];
      if (last === undefined || last <= cutoff) this.buckets.delete(k);
    }
  }

  check(key: string, nowMs = Date.now()): RateLimitCheck {
    this.sweep(nowMs);
    const cutoff = nowMs - this.windowMs;
    const recent = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.buckets.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    recent.push(nowMs);
    this.buckets.set(key, recent);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
      slotTimestamp: nowMs,
    };
  }

  /**
   * Release a previously consumed slot when downstream persistence fails (502/503)
   * so transient outages do not lock out legitimate callers.
   */
  release(key: string, slotTimestamp?: number): void {
    if (slotTimestamp === undefined) return;
    const stamps = this.buckets.get(key);
    if (!stamps) return;
    const idx = stamps.lastIndexOf(slotTimestamp);
    if (idx === -1) return;
    stamps.splice(idx, 1);
    if (stamps.length === 0) {
      this.buckets.delete(key);
    } else {
      this.buckets.set(key, stamps);
    }
  }
}

export class ContactIdempotencyCache {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly completed = new Map<
    string,
    { expiresAtMs: number; payloadHash: string; response: ContactSubmissionResponse }
  >();
  private readonly inFlight = new Map<
    string,
    { payloadHash: string; promise: Promise<ContactSubmissionResponse> }
  >();

  constructor(options?: { ttlMs?: number; maxEntries?: number }) {
    this.ttlMs = options?.ttlMs ?? 15 * 60 * 1000;
    this.maxEntries = options?.maxEntries ?? 5_000;
  }

  private sweep(nowMs: number): void {
    for (const [k, entry] of this.completed) {
      if (entry.expiresAtMs <= nowMs) this.completed.delete(k);
    }
    while (this.completed.size >= this.maxEntries) {
      const oldestKey = this.completed.keys().next().value;
      if (!oldestKey) break;
      this.completed.delete(oldestKey);
    }
  }

  getCompleted(
    key: string,
    payloadHash: string,
    nowMs = Date.now()
  ): { status: 'hit'; response: ContactSubmissionResponse } | { status: 'conflict' } | undefined {
    this.sweep(nowMs);
    const entry = this.completed.get(key);
    if (!entry) return undefined;
    if (entry.expiresAtMs <= nowMs) {
      this.completed.delete(key);
      return undefined;
    }
    if (entry.payloadHash !== payloadHash) {
      return { status: 'conflict' };
    }
    return { status: 'hit', response: entry.response };
  }

  getInFlight(
    key: string,
    payloadHash: string
  ): { status: 'hit'; promise: Promise<ContactSubmissionResponse> } | { status: 'conflict' } | undefined {
    const entry = this.inFlight.get(key);
    if (!entry) return undefined;
    if (entry.payloadHash !== payloadHash) {
      return { status: 'conflict' };
    }
    return { status: 'hit', promise: entry.promise };
  }

  setInFlight(key: string, payloadHash: string, promise: Promise<ContactSubmissionResponse>): void {
    this.inFlight.set(key, { payloadHash, promise });
  }

  clearInFlight(key: string): void {
    this.inFlight.delete(key);
  }

  setCompleted(
    key: string,
    payloadHash: string,
    response: ContactSubmissionResponse,
    nowMs = Date.now()
  ): void {
    this.sweep(nowMs);
    this.completed.set(key, {
      expiresAtMs: nowMs + this.ttlMs,
      payloadHash,
      response,
    });
  }
}

export function hashClientIp(ip: string): string {
  return crypto.createHash('sha256').update(ip || 'unknown').digest('hex').slice(0, 24);
}

export function hashNormalizedEmail(email: string): string {
  return crypto
    .createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex')
    .slice(0, 24);
}

/**
 * Strip CR/LF and ASCII control characters from single-line email headers/subjects.
 */
export function sanitizeHeaderText(value: string, maxLength = 120): string {
  return value.replace(/[\r\n\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

/**
 * Redact emails, connection URIs, and bearer tokens before emitting internal server logs.
 */
export function sanitizeServerLogDetail(detail: string, maxLength = 160): string {
  return detail
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[redacted-db-uri]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/[^\s@<>'"]+@[^\s@<>'"]+\.[^\s@<>'"]+/g, '[redacted-email]')
    .replace(/[\r\n\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Parse and bound an integer environment variable; prevents NaN or out-of-range settings.
 */
export function parseIntEnv(
  raw: string | undefined,
  fallback: number,
  bounds: { min: number; max: number }
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  if (!/^\d+$/.test(raw.trim())) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(parsed) || parsed < bounds.min || parsed > bounds.max) {
    return fallback;
  }
  return parsed;
}

/**
 * Validate a configured APP_URL value (scheme + host + optional port, no path/query).
 */
export function normalizeConfiguredAppUrl(raw: string | undefined): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (parsed.pathname !== '/' && parsed.pathname !== '') return '';
    if (parsed.search || parsed.hash || parsed.username || parsed.password) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Resolve the canonical site origin for link-preview metadata tags.
 * In production, strictly relies on a configured APP_URL (never reflects untrusted Host headers).
 */
export function resolveSiteOrigin(params: {
  appUrl?: string;
  isProduction: boolean;
  protocol?: string;
  host?: string;
}): string {
  const configured = normalizeConfiguredAppUrl(params.appUrl);
  if (configured) return configured;
  if (params.isProduction) return '';

  const host = (params.host ?? '').trim();
  const proto = params.protocol === 'https' ? 'https' : 'http';
  if (/^(localhost|127\.0\.0\.1|[a-z0-9.-]+)(:\d{1,5})?$/i.test(host)) {
    return `${proto}://${host}`;
  }
  return '';
}

/**
 * Validate Origin header on state-changing API requests (e.g. POST /api/contact).
 * Non-browser clients without an Origin header are permitted (still validated & rate-limited).
 */
export function isAllowedRequestOrigin(params: {
  origin?: string;
  appUrl?: string;
  corsAllowedOrigin?: string;
  requestHost?: string;
  isProduction: boolean;
}): boolean {
  const origin = (params.origin ?? '').trim();
  if (!origin) return true;

  const allowedOrigins = new Set<string>();
  const appOrigin = normalizeConfiguredAppUrl(params.appUrl);
  if (appOrigin) allowedOrigins.add(appOrigin);

  const corsOrigin = normalizeConfiguredAppUrl(params.corsAllowedOrigin);
  if (corsOrigin) allowedOrigins.add(corsOrigin);

  if (allowedOrigins.size > 0) {
    return allowedOrigins.has(origin);
  }

  // Fallback when neither APP_URL nor CORS_ALLOWED_ORIGIN is set:
  // allow exact same-host origin only.
  const host = (params.requestHost ?? '').trim().toLowerCase();
  if (!host) return !params.isProduction;
  try {
    const parsed = new URL(origin);
    if (params.isProduction && parsed.protocol !== 'https:') return false;
    return parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) return null;
  const match = /^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/.exec(authorizationHeader.trim());
  return match ? match[1] : null;
}

export interface PersistEnquiryInput {
  senderName: string;
  senderEmail: string;
  topic: string;
  message: string;
  spamScore: number;
  ipHash: string;
  userAgent: string;
  emailDispatchStatus: 'not_configured' | 'sent' | 'failed';
  emailProviderId?: string | null;
}

export interface PersistEnquiryResult {
  configured: boolean;
  persisted: boolean;
  enquiryId?: string;
  createdAt?: string;
  error?: string;
}

export interface UpdateEnquiryEmailStatusInput {
  enquiryId: string;
  emailDispatchStatus: 'not_configured' | 'sent' | 'failed';
  emailProviderId?: string | null;
}

export interface EmailRelayResult {
  configured: boolean;
  sent: boolean;
  providerId?: string;
  statusCode?: number;
  error?: string;
}

export interface ContactSubmissionResponse {
  httpStatus: number;
  body: {
    ok: boolean;
    id?: string;
    code:
      | 'ENQUIRY_STORED'
      | 'ENQUIRY_SENT'
      | 'VALIDATION_ERROR'
      | 'RATE_LIMITED'
      | 'IDEMPOTENCY_CONFLICT'
      | 'SPAM_REJECTED'
      | 'BACKEND_UNCONFIGURED'
      | 'EMAIL_NOT_CONFIGURED'
      | 'EMAIL_ERROR'
      | 'DATABASE_ERROR';
    message: string;
    error?: string;
    persisted: boolean;
    enquiryId?: string;
    createdAt?: string;
    emailDispatched: boolean;
    emailStatus: 'not_configured' | 'sent' | 'failed';
    duplicate?: boolean;
    retryAfterSeconds?: number;
    fieldErrors?: Record<string, string>;
  };
}

function isValidSupabaseHttpUrl(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned || cleaned.includes('YOUR_PROJECT_REF')) return false;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
    if (parsed.pathname !== '/' && parsed.pathname !== '') return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Reads the unverified JWT `role` claim strictly as a misconfiguration guard
 * (e.g. preventing an anon key from being accidentally placed in SUPABASE_SERVICE_ROLE_KEY).
 * NEVER used for authentication or authorization.
 */
function peekJwtRoleClaim(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as { role?: unknown };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

export function isPublicSupabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const publicUrl = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim();
  const publicAnon = (env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!isValidSupabaseHttpUrl(publicUrl)) return false;
  if (publicAnon.length < 12 || publicAnon.includes('YOUR_SUPABASE_ANON_KEY')) return false;
  // Reject accidentally supplying a service-role credential as the public anon key.
  if (publicAnon.startsWith('sb_secret_')) return false;
  const claimedRole = peekJwtRoleClaim(publicAnon);
  if (claimedRole === 'service_role') return false;
  return true;
}

/**
 * Strictly requires explicit server-side SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 * Never falls back to public VITE_ variables and rejects anon/publishable credentials.
 */
export function isServerSupabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const url = (env.SUPABASE_URL || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const publicAnon = (env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!isValidSupabaseHttpUrl(url)) return false;
  if (serviceKey.length < 20) return false;
  if (
    serviceKey.includes('YOUR_SERVER_ONLY') ||
    serviceKey.includes('YOUR_SUPABASE_ANON_KEY') ||
    serviceKey.includes('YOUR_SERVICE_ROLE')
  ) {
    return false;
  }
  if (publicAnon && serviceKey === publicAnon) return false;
  if (serviceKey.startsWith('sb_publishable_')) return false;

  const claimedRole = peekJwtRoleClaim(serviceKey);
  if (claimedRole === 'anon' || claimedRole === 'authenticated') return false;

  return true;
}

export function isEmailRelayConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const { apiKey, toEmail } = resolveResendConfig(env);
  return apiKey.length >= 10 && !apiKey.includes('YOUR_RESEND') && toEmail.includes('@');
}

// Reuse a singleton server-side Supabase client per URL/key tuple instead of allocating per request.
let cachedServiceClient: { cacheKey: string; client: SupabaseClient } | null = null;

export function getServerServiceSupabaseClient(env: NodeJS.ProcessEnv = process.env): SupabaseClient | null {
  if (!isServerSupabaseConfigured(env)) return null;
  const url = (env.SUPABASE_URL || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const cacheKey = `${url}::${crypto.createHash('sha256').update(serviceKey).digest('hex').slice(0, 12)}`;
  if (!cachedServiceClient || cachedServiceClient.cacheKey !== cacheKey) {
    cachedServiceClient = {
      cacheKey,
      client: createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    };
  }
  return cachedServiceClient.client;
}

async function withServerTimeout<T>(promise: PromiseLike<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type OwnerVerificationResult =
  | { authorized: true; userId: string; email: string }
  | {
      authorized: false;
      reason: 'unconfigured' | 'unauthenticated' | 'unauthorized' | 'unavailable';
    };

/**
 * Verifies a Bearer JWT against Supabase Auth and confirms EXACTLY ONE active
 * `role = 'owner'` row matching the authenticated user's `user_id` in public.admin_users.
 * Uses ONLY the public anon key + caller's JWT so PostgreSQL RLS enforces access directly.
 * Allocates a fresh client per request to prevent cross-request Authorization header bleed.
 */
export async function verifyOwnerBearerToken(
  token: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<OwnerVerificationResult> {
  if (!isPublicSupabaseConfigured(env)) {
    return { authorized: false, reason: 'unconfigured' };
  }
  const url = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim();
  const anonKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) {
    return { authorized: false, reason: 'unconfigured' };
  }

  try {
    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const userRes = await withServerTimeout(userClient.auth.getUser(token), 5000, 'auth_get_user');
    if (userRes.error) {
      const errStatus = (userRes.error as { status?: number }).status;
      if (typeof errStatus === 'number' && errStatus >= 500) {
        return { authorized: false, reason: 'unavailable' };
      }
      return { authorized: false, reason: 'unauthenticated' };
    }
    const authUserId = userRes.data?.user?.id;
    if (!authUserId) {
      return { authorized: false, reason: 'unauthenticated' };
    }

    const rowRes = await withServerTimeout(
      userClient
        .from('admin_users')
        .select('user_id, email, role, active')
        .eq('user_id', authUserId)
        .eq('active', true)
        .eq('role', 'owner')
        .limit(2),
      5000,
      'admin_users_verify'
    );

    if (rowRes.error) {
      return { authorized: false, reason: 'unavailable' };
    }

    const rows = Array.isArray(rowRes.data) ? rowRes.data : [];
    if (rows.length !== 1) {
      return { authorized: false, reason: 'unauthorized' };
    }

    const row = rows[0] as { user_id?: unknown; email?: unknown; role?: unknown; active?: unknown };
    if (row.user_id !== authUserId || row.active !== true || row.role !== 'owner') {
      return { authorized: false, reason: 'unauthorized' };
    }

    return {
      authorized: true,
      userId: String(row.user_id),
      email: String(row.email ?? ''),
    };
  } catch {
    return { authorized: false, reason: 'unavailable' };
  }
}

export async function persistEnquiryToSupabase(
  input: PersistEnquiryInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<PersistEnquiryResult> {
  const adminClient = getServerServiceSupabaseClient(env);
  if (!adminClient) {
    return {
      configured: false,
      persisted: false,
      error: 'Server-side Supabase credentials are not configured.',
    };
  }

  try {
    const { data, error } = await withServerTimeout(
      adminClient
        .from('cms_contact_enquiries')
        .insert({
          sender_name: input.senderName,
          sender_email: input.senderEmail,
          topic: input.topic,
          message: input.message,
          status: 'new',
          spam_score: input.spamScore,
          ip_hash: input.ipHash,
          user_agent: sanitizeHeaderText(input.userAgent, 240),
          email_dispatch_status: input.emailDispatchStatus,
          email_provider_id: input.emailProviderId ?? null,
        })
        .select('id, created_at')
        .single(),
      8000,
      'persist_contact_enquiry'
    );

    if (error || !data) {
      return {
        configured: true,
        persisted: false,
        error: error?.message ?? 'Database insert failed.',
      };
    }

    return {
      configured: true,
      persisted: true,
      enquiryId: String(data.id),
      createdAt: String(data.created_at),
    };
  } catch (err) {
    return {
      configured: true,
      persisted: false,
      error: err instanceof Error ? err.message : 'Database insert timed out.',
    };
  }
}

export async function updateEnquiryEmailDispatchStatus(
  input: UpdateEnquiryEmailStatusInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<boolean> {
  const adminClient = getServerServiceSupabaseClient(env);
  if (!adminClient) return false;
  try {
    const { error } = await withServerTimeout(
      adminClient
        .from('cms_contact_enquiries')
        .update({
          email_dispatch_status: input.emailDispatchStatus,
          email_provider_id: input.emailProviderId ?? null,
        })
        .eq('id', input.enquiryId),
      6000,
      'update_enquiry_email_status'
    );
    return !error;
  } catch {
    return false;
  }
}

export async function dispatchEnquiryEmailViaResend(
  input: {
    senderName: string;
    senderEmail: string;
    topic: string;
    message: string;
  },
  env: NodeJS.ProcessEnv = process.env
): Promise<EmailRelayResult> {
  const { apiKey, toEmail, fromEmail } = resolveResendConfig(env);
  const configured = isEmailRelayConfigured(env);

  if (!configured) {
    console.log('[contact/resend] Skipped send — config missing:', {
      resendApiKeyPresent: Boolean(apiKey),
      from: fromEmail,
      to: toEmail,
    });
    return { configured: false, sent: false };
  }

  const safeTopic = sanitizeHeaderText(input.topic, 100);
  const safeName = sanitizeHeaderText(input.senderName, 140);
  const safeReplyTo = sanitizeHeaderText(input.senderEmail, 200);
  const safeTo = sanitizeHeaderText(toEmail, 200);
  const safeFrom = sanitizeHeaderText(fromEmail, 200);

  const escapedName = escapeHtml(safeName);
  const escapedEmail = escapeHtml(safeReplyTo);
  const escapedTopic = escapeHtml(safeTopic);
  const escapedMessage = escapeHtml(input.message).replace(/\r?\n/g, '<br />');

  const html = `<!doctype html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0F172A; background: #F6F8FB; padding: 24px;">
    <div style="max-width: 600px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 24px;">
      <p style="margin: 0 0 8px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #2563EB; font-weight: 600;">
        JEYCYN OS · Contact Enquiry
      </p>
      <h2 style="margin: 0 0 16px; font-size: 20px; color: #0F172A;">
        ${escapedTopic}
      </h2>
      <p style="margin: 0 0 6px; font-size: 14px; color: #334155;">
        <strong>From:</strong> ${escapedName} &lt;${escapedEmail}&gt;
      </p>
      <p style="margin: 0 0 16px; font-size: 14px; color: #334155;">
        <strong>Topic:</strong> ${escapedTopic}
      </p>
      <div style="padding: 16px; border-radius: 10px; background: #F8FAFC; border: 1px solid #E2E8F0; font-size: 14px; line-height: 1.6; color: #0F172A;">
        ${escapedMessage}
      </div>
    </div>
  </body>
</html>`;

  console.log('[contact/resend] Before send:', {
    resendApiKeyPresent: Boolean(apiKey),
    resendApiKeyStartsWithRe: apiKey.startsWith('re_'),
    resendApiKeyLength: apiKey.length,
    from: safeFrom,
    to: [safeTo],
  });

  try {
    const resend = new Resend(apiKey);
    const { data, error } = await withServerTimeout(
      resend.emails.send({
        from: safeFrom,
        to: [safeTo],
        replyTo: safeReplyTo,
        subject: `[JEYCYN OS · ${safeTopic}] Enquiry from ${safeName}`,
        text: `From: ${safeName} <${safeReplyTo}>\nTopic: ${safeTopic}\n\n${input.message}`,
        html,
      }),
      10000,
      'resend_send_email'
    );

    console.log('[contact/resend] After send:', { data, error });

    if (error) {
      const maybeStatus = (error as { statusCode?: unknown }).statusCode;
      const statusCode =
        typeof maybeStatus === 'number' && maybeStatus >= 400 && maybeStatus <= 599
          ? maybeStatus
          : 500;
      const rawMsg = error.message || 'Resend rejected the email request.';
      if (/api key is invalid/i.test(rawMsg)) {
        const rawEnvKey = env.RESEND_API_KEY ?? '';
        const flags = [
          `startsWithRe=${apiKey.startsWith('re_')}`,
          `len=${apiKey.length}`,
          /\s/.test(apiKey) ? 'hasSpace=true' : '',
          /^bearer\s+/i.test(apiKey) ? 'hasBearer=true' : '',
          /^RESEND_API_KEY=/i.test(apiKey) ? 'hasEnvPrefix=true' : '',
          rawEnvKey !== apiKey ? 'trimmed=true' : '',
        ]
          .filter(Boolean)
          .join(', ');
        return {
          configured: true,
          sent: false,
          statusCode,
          error: `${rawMsg} (${flags}). Update RESEND_API_KEY in Secrets.`,
        };
      }
      return {
        configured: true,
        sent: false,
        statusCode,
        error: rawMsg,
      };
    }

    if (!data?.id) {
      return {
        configured: true,
        sent: false,
        statusCode: 500,
        error: 'Resend did not return a message ID.',
      };
    }

    return {
      configured: true,
      sent: true,
      providerId: data.id,
    };
  } catch (err) {
    console.log('[contact/resend] Send threw exception:', {
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      configured: true,
      sent: false,
      statusCode: 500,
      error: err instanceof Error ? err.message : 'Email delivery timeout or network failure.',
    };
  }
}

export function computeHeuristicSpamScore(params: {
  message: string;
  senderName: string;
}): number {
  let score = 0;
  const lower = params.message.toLowerCase();
  const urlMatches = params.message.match(/https?:\/\//gi) ?? [];
  if (urlMatches.length >= 3) score += 40;
  if (/(viagra|casino|crypto giveaway|guaranteed profit|seo backlinks)/i.test(lower)) {
    score += 60;
  }
  if (params.senderName.length > 80) score += 15;
  return Math.min(100, score);
}

export type ContactPrecheckResult =
  | {
      ok: true;
      ipHash: string;
      emailHash: string;
      compositeEmailKey: string;
      payloadHash: string;
      idempotencyKey: string;
    }
  | {
      ok: false;
      response: ContactSubmissionResponse;
    };

/**
 * Shared validation, honeypot, submission velocity, heuristic spam check, and
 * deterministic payload/idempotency fingerprinting used before allocating
 * distributed rate-limit slots or idempotency locks.
 */
export function inspectContactSubmission(
  body: unknown,
  ip: string,
  nowMs = Date.now()
): ContactPrecheckResult {
  const ipHash = hashClientIp(ip);
  const parsed = contactEnquirySubmissionSchema.safeParse(normalizeContactRequestBody(body));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      ok: false,
      response: {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Please correct the highlighted enquiry fields.',
          error: 'Please correct the highlighted enquiry fields.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
          fieldErrors,
        },
      },
    };
  }

  const data = parsed.data;
  if (data.website && data.website.trim().length > 0) {
    return {
      ok: false,
      response: {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_REJECTED',
          message: 'Automated spam filter rejected this submission.',
          error: 'Automated spam filter rejected this submission.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      },
    };
  }

  if (typeof data.formLoadedAtMs === 'number') {
    const elapsedMs = nowMs - data.formLoadedAtMs;
    if (elapsedMs < -60_000) {
      return {
        ok: false,
        response: {
          httpStatus: 400,
          body: {
            ok: false,
            code: 'SPAM_REJECTED',
            message: 'Invalid submission timestamp. Please refresh and try again.',
            error: 'Invalid submission timestamp. Please refresh and try again.',
            persisted: false,
            emailDispatched: false,
            emailStatus: 'not_configured',
          },
        },
      };
    }
    if (elapsedMs < 1200) {
      return {
        ok: false,
        response: {
          httpStatus: 400,
          body: {
            ok: false,
            code: 'SPAM_REJECTED',
            message: 'Submission arrived too quickly. Please review your message and try again.',
            error: 'Submission arrived too quickly. Please review your message and try again.',
            persisted: false,
            emailDispatched: false,
            emailStatus: 'not_configured',
          },
        },
      };
    }
  }

  const spamScore = computeHeuristicSpamScore({
    message: data.message,
    senderName: data.senderName,
  });
  if (spamScore >= 80) {
    return {
      ok: false,
      response: {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_REJECTED',
          message: 'Message flagged by spam protection rules.',
          error: 'Message flagged by spam protection rules.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      },
    };
  }

  const emailHash = hashNormalizedEmail(data.senderEmail);
  const compositeEmailKey = `${ipHash}::${emailHash}`;
  const payloadHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        ipHash,
        senderName: data.senderName.trim(),
        emailHash,
        topic: sanitizeHeaderText(data.topic, 100),
        message: data.message.trim(),
      })
    )
    .digest('hex')
    .slice(0, 32);

  const idempotencyKey = data.idempotencyKey
    ? `key:${crypto.createHash('sha256').update(data.idempotencyKey).digest('hex').slice(0, 32)}`
    : `fp:${payloadHash}`;

  return {
    ok: true,
    ipHash,
    emailHash,
    compositeEmailKey,
    payloadHash,
    idempotencyKey,
  };
}

export async function handleContactEnquirySubmission(params: {
  body: unknown;
  ip: string;
  userAgent?: string;
  nowMs?: number;
  rateLimiter: SlidingWindowRateLimiter;
  emailRateLimiter?: SlidingWindowRateLimiter;
  globalEmailRateLimiter?: SlidingWindowRateLimiter;
  idempotencyCache?: ContactIdempotencyCache;
  emailStatusRetryDelayMs?: number;
  persistFn?: (input: PersistEnquiryInput) => Promise<PersistEnquiryResult>;
  updateEmailStatusFn?: (input: UpdateEnquiryEmailStatusInput) => Promise<boolean>;
  emailFn?: (input: {
    senderName: string;
    senderEmail: string;
    topic: string;
    message: string;
  }) => Promise<EmailRelayResult>;
  onInternalError?: (event: string, detail: string) => void;
}): Promise<ContactSubmissionResponse> {
  const nowMs = params.nowMs ?? Date.now();
  const ipHash = hashClientIp(params.ip);

  // 1. Validate request payload strictly server-side before allocating rate-limit slots or DB calls
  const parsed = contactEnquirySubmissionSchema.safeParse(params.body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      httpStatus: 400,
      body: {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted enquiry fields.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
        fieldErrors,
      },
    };
  }

  const data = parsed.data;
  const emailHash = hashNormalizedEmail(data.senderEmail);
  const compositeEmailKey = `${ipHash}::${emailHash}`;

  // 2. Honeypot trap & submission velocity check
  if (data.website && data.website.trim().length > 0) {
    return {
      httpStatus: 400,
      body: {
        ok: false,
        code: 'SPAM_REJECTED',
        message: 'Automated spam filter rejected this submission.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      },
    };
  }

  if (typeof data.formLoadedAtMs === 'number') {
    const elapsedMs = nowMs - data.formLoadedAtMs;
    if (elapsedMs < -60_000) {
      return {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_REJECTED',
          message: 'Invalid submission timestamp. Please refresh and try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
    if (elapsedMs < 1200) {
      return {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_REJECTED',
          message: 'Submission arrived too quickly. Please review your message and try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
  }

  // 3. Idempotency check bound to normalized payload fingerprint.
  //    Reusing the same idempotencyKey with a different payload returns HTTP 409.
  const payloadHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        ipHash,
        senderName: data.senderName.trim(),
        emailHash,
        topic: sanitizeHeaderText(data.topic, 100),
        message: data.message.trim(),
      })
    )
    .digest('hex')
    .slice(0, 32);

  const idempotencyKey =
    params.idempotencyCache && data.idempotencyKey
      ? `key:${crypto.createHash('sha256').update(data.idempotencyKey).digest('hex').slice(0, 32)}`
      : params.idempotencyCache
        ? `fp:${payloadHash}`
        : undefined;

  if (params.idempotencyCache && idempotencyKey) {
    const existing = params.idempotencyCache.getCompleted(idempotencyKey, payloadHash, nowMs);
    if (existing?.status === 'conflict') {
      return {
        httpStatus: 409,
        body: {
          ok: false,
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'This submission key was already used for a different enquiry. Please try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
    if (existing?.status === 'hit') {
      return {
        httpStatus: existing.response.httpStatus,
        body: { ...existing.response.body, duplicate: true },
      };
    }
    const inflight = params.idempotencyCache.getInFlight(idempotencyKey, payloadHash);
    if (inflight?.status === 'conflict') {
      return {
        httpStatus: 409,
        body: {
          ok: false,
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'This submission key is already in use for a different enquiry. Please try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
    if (inflight?.status === 'hit') {
      const resolved = await inflight.promise;
      return {
        httpStatus: resolved.httpStatus,
        body: { ...resolved.body, duplicate: true },
      };
    }
  }

  const spamScore = computeHeuristicSpamScore({
    message: data.message,
    senderName: data.senderName,
  });

  if (spamScore >= 80) {
    return {
      httpStatus: 400,
      body: {
        ok: false,
        code: 'SPAM_REJECTED',
        message: 'Message flagged by spam protection rules.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      },
    };
  }

  // 4. Sliding-window rate limiting:
  //    - per-IP limit (5 / 15m in server.ts)
  //    - composite IP+email limit (prevents single IP flooding one address, and prevents rotating-IP
  //      attackers from locking out a legitimate visitor's email address after 3 requests)
  //    - optional high-ceiling global per-email limit (15 / 15m in server.ts)
  const consumedSlots: Array<{ limiter: SlidingWindowRateLimiter; key: string; ts?: number }> = [];
  const releaseAllSlots = () => {
    for (const slot of consumedSlots) {
      slot.limiter.release(slot.key, slot.ts);
    }
  };

  const ipLimit = params.rateLimiter.check(ipHash, nowMs);
  if (!ipLimit.allowed) {
    return {
      httpStatus: 429,
      body: {
        ok: false,
        code: 'RATE_LIMITED',
        message: `Too many enquiries submitted recently. Please wait ${ipLimit.retryAfterSeconds}s before trying again.`,
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      },
    };
  }
  consumedSlots.push({ limiter: params.rateLimiter, key: ipHash, ts: ipLimit.slotTimestamp });

  if (params.emailRateLimiter) {
    const emailLimit = params.emailRateLimiter.check(compositeEmailKey, nowMs);
    if (!emailLimit.allowed) {
      releaseAllSlots();
      return {
        httpStatus: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many enquiries submitted for this email recently. Please wait ${emailLimit.retryAfterSeconds}s before trying again.`,
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
          retryAfterSeconds: emailLimit.retryAfterSeconds,
        },
      };
    }
    consumedSlots.push({
      limiter: params.emailRateLimiter,
      key: compositeEmailKey,
      ts: emailLimit.slotTimestamp,
    });
  }

  if (params.globalEmailRateLimiter) {
    const globalLimit = params.globalEmailRateLimiter.check(emailHash, nowMs);
    if (!globalLimit.allowed) {
      releaseAllSlots();
      return {
        httpStatus: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many enquiries submitted for this email recently. Please wait ${globalLimit.retryAfterSeconds}s before trying again.`,
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
          retryAfterSeconds: globalLimit.retryAfterSeconds,
        },
      };
    }
    consumedSlots.push({
      limiter: params.globalEmailRateLimiter,
      key: emailHash,
      ts: globalLimit.slotTimestamp,
    });
  }

  const persistFn = params.persistFn ?? persistEnquiryToSupabase;
  const emailFn = params.emailFn ?? dispatchEnquiryEmailViaResend;
  const updateEmailStatusFn = params.updateEmailStatusFn ?? updateEnquiryEmailDispatchStatus;
  const retryDelayMs = params.emailStatusRetryDelayMs ?? 150;

  const execute = async (): Promise<ContactSubmissionResponse> => {
    // 5. Persist FIRST so an unconfigured or failing database never triggers outbound email or duplicates
    const dbResult = await persistFn({
      senderName: data.senderName,
      senderEmail: data.senderEmail,
      topic: sanitizeHeaderText(data.topic, 100),
      message: data.message,
      spamScore,
      ipHash,
      userAgent: params.userAgent ?? '',
      emailDispatchStatus: 'not_configured',
      emailProviderId: null,
    });

    if (!dbResult.configured) {
      releaseAllSlots();
      return {
        httpStatus: 503,
        body: {
          ok: false,
          code: 'BACKEND_UNCONFIGURED',
          message:
            'Backend database persistence is not configured in this environment. Use direct email or mailto draft below.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }

    if (!dbResult.persisted) {
      releaseAllSlots();
      if (dbResult.error) {
        params.onInternalError?.('contact_persist_failed', sanitizeServerLogDetail(dbResult.error));
      }
      return {
        httpStatus: 502,
        body: {
          ok: false,
          code: 'DATABASE_ERROR',
          message:
            'Unable to save your enquiry right now. Please try again later or use direct email below.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }

    // 6. Only after confirmed persistence, dispatch optional email notification and record its status
    const emailResult = await emailFn({
      senderName: data.senderName,
      senderEmail: data.senderEmail,
      topic: data.topic,
      message: data.message,
    });

    const emailStatus: 'not_configured' | 'sent' | 'failed' = !emailResult.configured
      ? 'not_configured'
      : emailResult.sent
        ? 'sent'
        : 'failed';

    if (emailResult.configured && !emailResult.sent && emailResult.error) {
      params.onInternalError?.(
        'contact_email_dispatch_failed',
        sanitizeServerLogDetail(emailResult.error)
      );
    }

    if (dbResult.enquiryId && emailResult.configured) {
      const updateInput: UpdateEnquiryEmailStatusInput = {
        enquiryId: dbResult.enquiryId,
        emailDispatchStatus: emailStatus,
        emailProviderId: emailResult.providerId ?? null,
      };
      let updated = await updateEmailStatusFn(updateInput);
      if (!updated) {
        if (retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }
        updated = await updateEmailStatusFn(updateInput);
      }
      if (!updated) {
        params.onInternalError?.(
          'contact_email_status_update_failed',
          `Status update failed after retry for enquiry ${dbResult.enquiryId}`
        );
      }
    }

    return {
      httpStatus: 201,
      body: {
        ok: true,
        code: 'ENQUIRY_STORED',
        message: emailResult.sent
          ? 'Your enquiry was saved to the CMS database and dispatched via email relay.'
          : 'Your enquiry was saved to the CMS database for review.',
        persisted: true,
        enquiryId: dbResult.enquiryId,
        createdAt: dbResult.createdAt,
        emailDispatched: emailResult.sent,
        emailStatus,
      },
    };
  };

  if (params.idempotencyCache && idempotencyKey) {
    const promise = execute();
    params.idempotencyCache.setInFlight(idempotencyKey, payloadHash, promise);
    try {
      const response = await promise;
      if (response.httpStatus === 201 && response.body.persisted) {
        params.idempotencyCache.setCompleted(idempotencyKey, payloadHash, response, nowMs);
      }
      return response;
    } catch (err) {
      releaseAllSlots();
      throw err;
    } finally {
      params.idempotencyCache.clearInFlight(idempotencyKey);
    }
  }

  try {
    return await execute();
  } catch (err) {
    releaseAllSlots();
    throw err;
  }
}

/**
 * Direct server-side Resend delivery handler used when Supabase server persistence
 * is not configured. Validates input, checks spam/rate limits/idempotency, sends via
 * the Resend SDK, and propagates real 4xx/5xx error statuses without faking success.
 */
export async function handleDirectResendContactSubmission(params: {
  body: unknown;
  ip: string;
  nowMs?: number;
  rateLimiter: SlidingWindowRateLimiter;
  emailRateLimiter?: SlidingWindowRateLimiter;
  globalEmailRateLimiter?: SlidingWindowRateLimiter;
  idempotencyCache?: ContactIdempotencyCache;
  emailFn?: (input: {
    senderName: string;
    senderEmail: string;
    topic: string;
    message: string;
  }) => Promise<EmailRelayResult>;
  onInternalError?: (event: string, detail: string) => void;
}): Promise<ContactSubmissionResponse> {
  const nowMs = params.nowMs ?? Date.now();
  const ipHash = hashClientIp(params.ip);

  const parsed = contactEnquirySubmissionSchema.safeParse(normalizeContactRequestBody(params.body));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      httpStatus: 400,
      body: {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Please correct the highlighted enquiry fields.',
        error: 'Please correct the highlighted enquiry fields.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
        fieldErrors,
      },
    };
  }

  const data = parsed.data;
  const emailHash = hashNormalizedEmail(data.senderEmail);
  const compositeEmailKey = `${ipHash}::${emailHash}`;

  if (data.website && data.website.trim().length > 0) {
    return {
      httpStatus: 400,
      body: {
        ok: false,
        code: 'SPAM_REJECTED',
        message: 'Automated spam filter rejected this submission.',
        error: 'Automated spam filter rejected this submission.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      },
    };
  }

  if (typeof data.formLoadedAtMs === 'number') {
    const elapsedMs = nowMs - data.formLoadedAtMs;
    if (elapsedMs < -60_000) {
      return {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_REJECTED',
          message: 'Invalid submission timestamp. Please refresh and try again.',
          error: 'Invalid submission timestamp. Please refresh and try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
    if (elapsedMs < 1200) {
      return {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_REJECTED',
          message: 'Submission arrived too quickly. Please review your message and try again.',
          error: 'Submission arrived too quickly. Please review your message and try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
  }

  const spamScore = computeHeuristicSpamScore({
    message: data.message,
    senderName: data.senderName,
  });

  if (spamScore >= 80) {
    return {
      httpStatus: 400,
      body: {
        ok: false,
        code: 'SPAM_REJECTED',
        message: 'Message flagged by spam protection rules.',
        error: 'Message flagged by spam protection rules.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      },
    };
  }

  const payloadHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        ipHash,
        senderName: data.senderName.trim(),
        emailHash,
        topic: sanitizeHeaderText(data.topic, 100),
        message: data.message.trim(),
      })
    )
    .digest('hex')
    .slice(0, 32);

  const idempotencyKey =
    params.idempotencyCache && data.idempotencyKey
      ? `key:${crypto.createHash('sha256').update(data.idempotencyKey).digest('hex').slice(0, 32)}`
      : params.idempotencyCache
        ? `fp:${payloadHash}`
        : undefined;

  if (params.idempotencyCache && idempotencyKey) {
    const existing = params.idempotencyCache.getCompleted(idempotencyKey, payloadHash, nowMs);
    if (existing?.status === 'conflict') {
      return {
        httpStatus: 409,
        body: {
          ok: false,
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'This submission key was already used for a different enquiry. Please try again.',
          error: 'This submission key was already used for a different enquiry. Please try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
    if (existing?.status === 'hit') {
      return {
        httpStatus: existing.response.httpStatus,
        body: { ...existing.response.body, duplicate: true },
      };
    }
    const inflight = params.idempotencyCache.getInFlight(idempotencyKey, payloadHash);
    if (inflight?.status === 'conflict') {
      return {
        httpStatus: 409,
        body: {
          ok: false,
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'This submission key is already in use for a different enquiry. Please try again.',
          error: 'This submission key is already in use for a different enquiry. Please try again.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }
    if (inflight?.status === 'hit') {
      const resolved = await inflight.promise;
      return {
        httpStatus: resolved.httpStatus,
        body: { ...resolved.body, duplicate: true },
      };
    }
  }

  const consumedSlots: Array<{ limiter: SlidingWindowRateLimiter; key: string; ts?: number }> = [];
  const releaseAllSlots = () => {
    for (const slot of consumedSlots) {
      slot.limiter.release(slot.key, slot.ts);
    }
  };

  const ipLimit = params.rateLimiter.check(ipHash, nowMs);
  if (!ipLimit.allowed) {
    return {
      httpStatus: 429,
      body: {
        ok: false,
        code: 'RATE_LIMITED',
        message: `Too many enquiries submitted recently. Please wait ${ipLimit.retryAfterSeconds}s before trying again.`,
        error: `Too many enquiries submitted recently. Please wait ${ipLimit.retryAfterSeconds}s before trying again.`,
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      },
    };
  }
  consumedSlots.push({ limiter: params.rateLimiter, key: ipHash, ts: ipLimit.slotTimestamp });

  if (params.emailRateLimiter) {
    const emailLimit = params.emailRateLimiter.check(compositeEmailKey, nowMs);
    if (!emailLimit.allowed) {
      releaseAllSlots();
      return {
        httpStatus: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many enquiries submitted for this email recently. Please wait ${emailLimit.retryAfterSeconds}s before trying again.`,
          error: `Too many enquiries submitted for this email recently. Please wait ${emailLimit.retryAfterSeconds}s before trying again.`,
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
          retryAfterSeconds: emailLimit.retryAfterSeconds,
        },
      };
    }
    consumedSlots.push({
      limiter: params.emailRateLimiter,
      key: compositeEmailKey,
      ts: emailLimit.slotTimestamp,
    });
  }

  if (params.globalEmailRateLimiter) {
    const globalLimit = params.globalEmailRateLimiter.check(emailHash, nowMs);
    if (!globalLimit.allowed) {
      releaseAllSlots();
      return {
        httpStatus: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many enquiries submitted for this email recently. Please wait ${globalLimit.retryAfterSeconds}s before trying again.`,
          error: `Too many enquiries submitted for this email recently. Please wait ${globalLimit.retryAfterSeconds}s before trying again.`,
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
          retryAfterSeconds: globalLimit.retryAfterSeconds,
        },
      };
    }
    consumedSlots.push({
      limiter: params.globalEmailRateLimiter,
      key: emailHash,
      ts: globalLimit.slotTimestamp,
    });
  }

  const emailFn = params.emailFn ?? dispatchEnquiryEmailViaResend;

  const execute = async (): Promise<ContactSubmissionResponse> => {
    const emailResult = await emailFn({
      senderName: data.senderName,
      senderEmail: data.senderEmail,
      topic: data.topic,
      message: data.message,
    });

    if (!emailResult.configured) {
      releaseAllSlots();
      const message =
        'Email sending is not configured on the server (missing RESEND_API_KEY).';
      return {
        httpStatus: 503,
        body: {
          ok: false,
          code: 'EMAIL_NOT_CONFIGURED',
          error: message,
          message,
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        },
      };
    }

    if (!emailResult.sent || !emailResult.providerId) {
      releaseAllSlots();
      const safeError = sanitizeServerLogDetail(
        emailResult.error ?? 'Failed to deliver email via Resend.',
        240
      );
      params.onInternalError?.('contact_resend_failed', safeError);
      const httpStatus =
        emailResult.statusCode && emailResult.statusCode >= 400 && emailResult.statusCode <= 599
          ? emailResult.statusCode
          : 500;
      return {
        httpStatus,
        body: {
          ok: false,
          code: 'EMAIL_ERROR',
          error: safeError,
          message: safeError,
          persisted: false,
          emailDispatched: false,
          emailStatus: 'failed',
        },
      };
    }

    return {
      httpStatus: 200,
      body: {
        ok: true,
        id: emailResult.providerId,
        enquiryId: emailResult.providerId,
        code: 'ENQUIRY_SENT',
        message: 'Your message has been sent.',
        persisted: false,
        emailDispatched: true,
        emailStatus: 'sent',
      },
    };
  };

  if (params.idempotencyCache && idempotencyKey) {
    const promise = execute();
    params.idempotencyCache.setInFlight(idempotencyKey, payloadHash, promise);
    try {
      const response = await promise;
      if (response.httpStatus === 200 && response.body.ok) {
        params.idempotencyCache.setCompleted(idempotencyKey, payloadHash, response, nowMs);
      }
      return response;
    } catch (err) {
      releaseAllSlots();
      throw err;
    } finally {
      params.idempotencyCache.clearInFlight(idempotencyKey);
    }
  }

  try {
    return await execute();
  } catch (err) {
    releaseAllSlots();
    throw err;
  }
}
