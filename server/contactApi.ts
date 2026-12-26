import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { contactEnquirySubmissionSchema } from '../src/cms/validation.ts';

export interface RateLimitCheck {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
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
    };
  }
}

export function hashClientIp(ip: string): string {
  return crypto.createHash('sha256').update(ip || 'unknown').digest('hex').slice(0, 24);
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

export interface EmailRelayResult {
  configured: boolean;
  sent: boolean;
  providerId?: string;
  error?: string;
}

export interface ContactSubmissionResponse {
  httpStatus: number;
  body: {
    ok: boolean;
    code:
      | 'ENQUIRY_STORED'
      | 'VALIDATION_ERROR'
      | 'RATE_LIMITED'
      | 'SPAM_REJECTED'
      | 'BACKEND_UNCONFIGURED'
      | 'DATABASE_ERROR';
    message: string;
    persisted: boolean;
    enquiryId?: string;
    createdAt?: string;
    emailDispatched: boolean;
    emailStatus: 'not_configured' | 'sent' | 'failed';
    retryAfterSeconds?: number;
    fieldErrors?: Record<string, string>;
  };
}

export function isServerSupabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return (
    Boolean(url.startsWith('https://') || url.startsWith('http://')) &&
    !url.includes('YOUR_PROJECT_REF') &&
    serviceKey.length >= 20 &&
    !serviceKey.includes('YOUR_SERVER_ONLY')
  );
}

export function isEmailRelayConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const resendKey = (env.RESEND_API_KEY || '').trim();
  const notifyEmail = (env.CONTACT_NOTIFY_EMAIL || '').trim();
  return resendKey.length >= 10 && !resendKey.includes('YOUR_RESEND') && notifyEmail.includes('@');
}

export async function persistEnquiryToSupabase(
  input: PersistEnquiryInput,
  env: NodeJS.ProcessEnv = process.env
): Promise<PersistEnquiryResult> {
  if (!isServerSupabaseConfigured(env)) {
    return {
      configured: false,
      persisted: false,
      error: 'Server-side Supabase credentials (SUPABASE_SERVICE_ROLE_KEY) are not configured.',
    };
  }

  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await adminClient
    .from('cms_contact_enquiries')
    .insert({
      sender_name: input.senderName,
      sender_email: input.senderEmail,
      topic: input.topic,
      message: input.message,
      status: 'new',
      spam_score: input.spamScore,
      ip_hash: input.ipHash,
      user_agent: input.userAgent.slice(0, 240),
      email_dispatch_status: input.emailDispatchStatus,
      email_provider_id: input.emailProviderId ?? null,
    })
    .select('id, created_at')
    .single();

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
  if (!isEmailRelayConfigured(env)) {
    return { configured: false, sent: false };
  }

  const resendKey = (env.RESEND_API_KEY || '').trim();
  const toEmail = (env.CONTACT_NOTIFY_EMAIL || '').trim();
  const fromEmail = (env.CONTACT_FROM_EMAIL || 'JEYCYN OS <onboarding@resend.dev>').trim();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        reply_to: input.senderEmail,
        subject: `[JEYCYN OS · ${input.topic}] Enquiry from ${input.senderName}`,
        text: `From: ${input.senderName} <${input.senderEmail}>\nTopic: ${input.topic}\n\n${input.message}`,
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        configured: true,
        sent: false,
        error: `Email provider rejected request (${res.status}): ${errText.slice(0, 120)}`,
      };
    }

    const json = (await res.json()) as { id?: string };
    return {
      configured: true,
      sent: Boolean(json?.id),
      providerId: json?.id,
    };
  } catch (err) {
    return {
      configured: true,
      sent: false,
      error: err instanceof Error ? err.message : 'Email relay timeout or network failure.',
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

export async function handleContactEnquirySubmission(params: {
  body: unknown;
  ip: string;
  userAgent?: string;
  nowMs?: number;
  rateLimiter: SlidingWindowRateLimiter;
  persistFn?: (input: PersistEnquiryInput) => Promise<PersistEnquiryResult>;
  emailFn?: (input: {
    senderName: string;
    senderEmail: string;
    topic: string;
    message: string;
  }) => Promise<EmailRelayResult>;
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

  // 2. Honeypot trap & inhuman submission velocity check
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

  if (typeof data.formLoadedAtMs === 'number' && nowMs - data.formLoadedAtMs < 1200) {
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

  // 3. Sliding-window per-IP rate limiting
  const limit = params.rateLimiter.check(ipHash, nowMs);
  if (!limit.allowed) {
    return {
      httpStatus: 429,
      body: {
        ok: false,
        code: 'RATE_LIMITED',
        message: `Too many enquiries submitted recently. Please wait ${limit.retryAfterSeconds}s before trying again.`,
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
        retryAfterSeconds: limit.retryAfterSeconds,
      },
    };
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

  const persistFn = params.persistFn ?? persistEnquiryToSupabase;
  const emailFn = params.emailFn ?? dispatchEnquiryEmailViaResend;

  // 4. Optional server-side email relay (never fakes confirmation if unconfigured or rejected)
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

  // 5. Persist enquiry record to Supabase PostgreSQL
  const dbResult = await persistFn({
    senderName: data.senderName,
    senderEmail: data.senderEmail,
    topic: data.topic,
    message: data.message,
    spamScore,
    ipHash,
    userAgent: params.userAgent ?? '',
    emailDispatchStatus: emailStatus,
    emailProviderId: emailResult.providerId ?? null,
  });

  if (!dbResult.configured) {
    return {
      httpStatus: 503,
      body: {
        ok: false,
        code: 'BACKEND_UNCONFIGURED',
        message:
          'Backend database persistence is not configured in this environment. Use direct email or mailto draft below.',
        persisted: false,
        emailDispatched: emailResult.sent,
        emailStatus,
      },
    };
  }

  if (!dbResult.persisted) {
    return {
      httpStatus: 502,
      body: {
        ok: false,
        code: 'DATABASE_ERROR',
        message: dbResult.error ?? 'Unable to persist enquiry in database.',
        persisted: false,
        emailDispatched: emailResult.sent,
        emailStatus,
      },
    };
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
}
