import crypto from 'node:crypto';
import {
  REVIEW_CONSENT_VERSION,
  type ReviewSubmissionErrorCode,
} from '../src/cms/reviewTranslations.ts';
import { publicClientReviewSubmissionSchema } from '../src/cms/validation.ts';
import {
  SlidingWindowRateLimiter,
  computeHeuristicSpamScore,
  getServerServiceSupabaseClient,
  hashClientIp,
  isServerSupabaseConfigured,
  sanitizeHeaderText,
} from './contactApi.ts';

export interface ReviewSubmissionResponseBody {
  ok: boolean;
  code: 'REVIEW_SUBMITTED' | ReviewSubmissionErrorCode;
  message: string;
  reviewId?: string;
  status?: 'pending';
  duplicate?: boolean;
  retryAfterSeconds?: number;
  fieldErrors?: Record<string, string>;
}

export interface ReviewSubmissionResponse {
  httpStatus: number;
  body: ReviewSubmissionResponseBody;
}

export interface NormalizedPublicReviewData {
  clientName: string;
  organisation?: string;
  serviceOrProject: string;
  reviewText: string;
  rating: number | null;
  consentGiven: true;
  consentLanguage: 'en' | 'sw';
  consentVersion: string;
  consentAt: string;
  spamScore: number;
  ipHash: string;
}

export type ReviewPrecheckResult =
  | {
      ok: true;
      ipHash: string;
      payloadHash: string;
      idempotencyKey: string;
      spamScore: number;
      data: NormalizedPublicReviewData;
    }
  | {
      ok: false;
      response: ReviewSubmissionResponse;
    };

const MIN_REVIEW_FORM_FILL_MS = 2_500;
const REVIEW_SPAM_REJECT_THRESHOLD = 60;

export function computeReviewSpamScore(params: {
  clientName: string;
  reviewText: string;
  serviceOrProject: string;
}): number {
  let score = computeHeuristicSpamScore({
    senderName: params.clientName,
    message: params.reviewText,
  });

  const combined = `${params.serviceOrProject} ${params.reviewText}`;
  if (/(telegram|whatsapp\s*\+|earn\s+\$\d+|free\s+followers|backlinks|buy\s+now)/i.test(combined)) {
    score += 45;
  }
  if (/(.)\1{9,}/.test(params.reviewText)) {
    score += 25;
  }
  return Math.min(100, score);
}

/**
 * Normalises incoming payload shape and strips any forbidden client-controlled
 * fields (status, featured, approved_at, consent_at, consent_version, source).
 */
export function inspectReviewSubmission(
  body: unknown,
  ip: string,
  nowMs = Date.now()
): ReviewPrecheckResult {
  const ipHash = hashClientIp(ip);

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      response: {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Invalid review submission payload.',
        },
      },
    };
  }

  const parsed = publicClientReviewSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    let consentIssue = false;
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (key === 'consentGiven') consentIssue = true;
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      response: {
        httpStatus: 400,
        body: {
          ok: false,
          code: consentIssue ? 'CONSENT_REQUIRED' : 'VALIDATION_ERROR',
          message:
            parsed.error.issues[0]?.message ??
            'Please review the highlighted fields and try again.',
          fieldErrors,
        },
      },
    };
  }

  const value = parsed.data;

  // Honeypot trap
  if (value.website && value.website.trim().length > 0) {
    return {
      ok: false,
      response: {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_DETECTED',
          message: 'This submission could not be accepted.',
        },
      },
    };
  }

  // Submission velocity check (bot protection)
  if (
    typeof value.formLoadedAtMs === 'number' &&
    Number.isFinite(value.formLoadedAtMs) &&
    value.formLoadedAtMs > 0
  ) {
    const elapsedMs = nowMs - value.formLoadedAtMs;
    if (elapsedMs >= 0 && elapsedMs < MIN_REVIEW_FORM_FILL_MS) {
      return {
        ok: false,
        response: {
          httpStatus: 400,
          body: {
            ok: false,
            code: 'SPAM_DETECTED',
            message: 'Submission sent too quickly. Please try again.',
          },
        },
      };
    }
  }

  const clientName = sanitizeHeaderText(value.clientName, 120);
  const serviceOrProject = sanitizeHeaderText(value.serviceOrProject, 120);
  const organisation = value.organisation ? sanitizeHeaderText(value.organisation, 120) : undefined;
  const reviewText = value.reviewText.trim();

  const spamScore = computeReviewSpamScore({
    clientName,
    serviceOrProject,
    reviewText,
  });

  if (spamScore >= REVIEW_SPAM_REJECT_THRESHOLD) {
    return {
      ok: false,
      response: {
        httpStatus: 400,
        body: {
          ok: false,
          code: 'SPAM_DETECTED',
          message: 'This submission could not be accepted.',
        },
      },
    };
  }

  const payloadHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        clientName: clientName.toLowerCase(),
        organisation: (organisation ?? '').toLowerCase(),
        serviceOrProject: serviceOrProject.toLowerCase(),
        reviewText,
        rating: value.rating,
        consentLanguage: value.consentLanguage,
      })
    )
    .digest('hex')
    .slice(0, 32);

  const timeBucket = Math.floor(nowMs / (15 * 60 * 1000));
  const idempotencyKey = value.idempotencyKey
    ? `review:${value.idempotencyKey}`
    : `review-auto:${ipHash}:${payloadHash.slice(0, 16)}:${timeBucket}`;

  return {
    ok: true,
    ipHash,
    payloadHash,
    idempotencyKey,
    spamScore,
    data: {
      clientName,
      organisation,
      serviceOrProject,
      reviewText,
      rating: value.rating,
      consentGiven: true,
      consentLanguage: value.consentLanguage,
      // Server-controlled consent wording version and timestamp — never trusted from client.
      consentVersion: REVIEW_CONSENT_VERSION,
      consentAt: new Date(nowMs).toISOString(),
      spamScore,
      ipHash,
    },
  };
}

export interface PersistReviewResult {
  configured: boolean;
  persisted: boolean;
  reviewId?: string;
  error?: string;
}

export async function persistPublicReviewToSupabase(
  input: NormalizedPublicReviewData,
  env: NodeJS.ProcessEnv = process.env
): Promise<PersistReviewResult> {
  const adminClient = getServerServiceSupabaseClient(env);
  if (!adminClient) {
    return {
      configured: false,
      persisted: false,
      error: 'Server-side Supabase credentials are not configured.',
    };
  }

  try {
    const { data, error } = await adminClient
      .from('cms_reviews')
      .insert({
        client_name: input.clientName,
        organisation: input.organisation ?? null,
        service_or_project: input.serviceOrProject,
        review_text: input.reviewText,
        rating: input.rating,
        // Always forced server-side: public submissions enter pending and cannot self-publish or feature.
        status: 'pending',
        featured: false,
        sort_order: 0,
        approved_at: null,
        rejected_at: null,
        source: 'public',
        consent_given: true,
        consent_language: input.consentLanguage,
        consent_version: input.consentVersion,
        consent_at: input.consentAt,
        ip_hash: input.ipHash,
        spam_score: input.spamScore,
      })
      .select('id')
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
      reviewId: String(data.id),
    };
  } catch (err) {
    return {
      configured: true,
      persisted: false,
      error: err instanceof Error ? err.message : 'Database insert failed.',
    };
  }
}

export interface ReviewSubmissionHandlerParams {
  body: unknown;
  ip: string;
  nowMs?: number;
  env?: NodeJS.ProcessEnv;
  rateLimiter?: SlidingWindowRateLimiter;
  globalRateLimiter?: SlidingWindowRateLimiter;
  persistFn?: (
    input: NormalizedPublicReviewData,
    env: NodeJS.ProcessEnv
  ) => Promise<PersistReviewResult>;
  onInternalError?: (event: string, detail: string) => void;
}

export async function handlePublicReviewSubmission(
  params: ReviewSubmissionHandlerParams
): Promise<ReviewSubmissionResponse> {
  const env = params.env ?? process.env;
  const nowMs = params.nowMs ?? Date.now();
  const precheck = inspectReviewSubmission(params.body, params.ip, nowMs);
  if (!precheck.ok) {
    return precheck.response;
  }

  let ipSlot: number | undefined;
  let globalSlot: number | undefined;

  if (params.rateLimiter) {
    const check = params.rateLimiter.check(precheck.ipHash, nowMs);
    if (!check.allowed) {
      return {
        httpStatus: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many review submissions recently. Please wait ${check.retryAfterSeconds}s and try again.`,
          retryAfterSeconds: check.retryAfterSeconds,
        },
      };
    }
    ipSlot = check.slotTimestamp;
  }

  if (params.globalRateLimiter) {
    const check = params.globalRateLimiter.check('reviews-global', nowMs);
    if (!check.allowed) {
      params.rateLimiter?.release(precheck.ipHash, ipSlot);
      return {
        httpStatus: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many review submissions recently. Please wait ${check.retryAfterSeconds}s and try again.`,
          retryAfterSeconds: check.retryAfterSeconds,
        },
      };
    }
    globalSlot = check.slotTimestamp;
  }

  if (!params.persistFn && !isServerSupabaseConfigured(env)) {
    params.rateLimiter?.release(precheck.ipHash, ipSlot);
    params.globalRateLimiter?.release('reviews-global', globalSlot);
    return {
      httpStatus: 503,
      body: {
        ok: false,
        code: 'BACKEND_UNCONFIGURED',
        message: 'The review submission service is temporarily unavailable.',
      },
    };
  }

  const persist = params.persistFn ?? persistPublicReviewToSupabase;
  const result = await persist(precheck.data, env);

  if (!result.configured) {
    params.rateLimiter?.release(precheck.ipHash, ipSlot);
    params.globalRateLimiter?.release('reviews-global', globalSlot);
    return {
      httpStatus: 503,
      body: {
        ok: false,
        code: 'BACKEND_UNCONFIGURED',
        message: 'The review submission service is temporarily unavailable.',
      },
    };
  }

  if (!result.persisted) {
    params.rateLimiter?.release(precheck.ipHash, ipSlot);
    params.globalRateLimiter?.release('reviews-global', globalSlot);
    params.onInternalError?.('review_db_persist_failed', result.error ?? 'Unknown database error');
    return {
      httpStatus: 502,
      body: {
        ok: false,
        code: 'DATABASE_ERROR',
        message: 'Unable to save your review right now. Please try again later.',
      },
    };
  }

  return {
    httpStatus: 201,
    body: {
      ok: true,
      code: 'REVIEW_SUBMITTED',
      message: 'Review received and queued for moderation.',
      reviewId: result.reviewId,
      status: 'pending',
    },
  };
}
