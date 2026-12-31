import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  REVIEW_CONSENT_VERSION,
  REVIEW_COPY,
  mapReviewErrorCodeToMessage,
} from '../src/cms/reviewTranslations';
import { ClientReviewRecord, PortfolioContentSnapshot } from '../src/cms/schema';
import { SnapshotContentRepository } from '../src/cms/SnapshotContentRepository';
import { publicClientReviewSubmissionSchema } from '../src/cms/validation';
import { mapReviewRow } from '../src/lib/supabase/mappers';
import { SlidingWindowRateLimiter } from '../server/contactApi';
import {
  handlePublicReviewSubmission,
  inspectReviewSubmission,
} from '../server/reviewsApi';
import {
  buildReviewEndpointHandler,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from '../server/vercelHttp';

const rootDir = process.cwd();
const readText = (relPath: string) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

function makeSnapshot(reviews: ClientReviewRecord[]): PortfolioContentSnapshot {
  return {
    profile: {
      id: 'profile-primary',
      fullName: 'Test Owner',
      alias: 'Owner',
      headline: 'Headline',
      philosophy: 'Philosophy',
      summary: 'Summary',
      avatarAssetId: 'avatar-default',
      updatedAt: '2026-10-01T00:00:00Z',
    },
    specialties: [],
    projects: [],
    projectDocumentation: [],
    mediaAssets: {},
    experience: [],
    achievements: [],
    communityActivities: [],
    contactInformation: {
      id: 'contact-primary',
      primaryEmail: 'owner@example.com',
      inquiryTopics: [],
      availabilityNote: '',
      channels: [],
      updatedAt: '2026-10-01T00:00:00Z',
    },
    desktopApps: [],
    reviews,
  };
}

function makeMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let rawBody = '';

  return {
    setHeader(name: string, value: string | string[]) {
      headers.set(name.toLowerCase(), Array.isArray(value) ? value.join(', ') : value);
      return this;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    get statusCode() {
      return statusCode;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        rawBody += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
      return this;
    },
    getJson() {
      return rawBody ? JSON.parse(rawBody) : null;
    },
  };
}

test('bilingual dictionaries include exact English and Kiswahili consent wording verbatim', () => {
  // Exact English consent wording
  assert.equal(REVIEW_COPY.en.consent.heading, 'Publication consent');
  assert.equal(
    REVIEW_COPY.en.consent.body,
    'I confirm that this review reflects my genuine experience. I agree that JEYCYN Solutions may publish my review and chosen display name on its website. I understand that I can request the removal of my published review.'
  );
  assert.equal(
    `${REVIEW_COPY.en.consent.checkboxPrefix}${REVIEW_COPY.en.consent.privacyNoticeLinkText}${REVIEW_COPY.en.consent.checkboxSuffix}`,
    'I have read the Privacy Notice.'
  );

  // Exact Kiswahili consent wording
  assert.equal(REVIEW_COPY.sw.consent.heading, 'Idhini ya kuchapisha maoni');
  assert.equal(
    REVIEW_COPY.sw.consent.body,
    'Ninathibitisha kuwa maoni haya yanaeleza uzoefu wangu halisi. Ninakubali JEYCYN Solutions kuchapisha maoni yangu pamoja na jina nililochagua kwenye tovuti yake. Ninaelewa kuwa ninaweza kuomba maoni yangu yaliyochapishwa yaondolewe.'
  );
  assert.equal(
    `${REVIEW_COPY.sw.consent.checkboxPrefix}${REVIEW_COPY.sw.consent.privacyNoticeLinkText}${REVIEW_COPY.sw.consent.checkboxSuffix}`,
    'Nimesoma Taarifa ya Faragha.'
  );

  // Ensure Kiswahili verb agreement fix is present
  assert.match(REVIEW_COPY.sw.success.message, /yaidhinishwe/);
  assert.doesNotMatch(REVIEW_COPY.sw.success.message, /yuidhinishwe/);

  // Ensure error mapper translates cleanly in both languages
  assert.equal(
    mapReviewErrorCodeToMessage('en', 'CONSENT_REQUIRED'),
    REVIEW_COPY.en.validation.consentRequired
  );
  assert.equal(
    mapReviewErrorCodeToMessage('sw', 'CONSENT_REQUIRED'),
    REVIEW_COPY.sw.validation.consentRequired
  );
  assert.match(mapReviewErrorCodeToMessage('sw', 'RATE_LIMITED', 30), /30/);
  assert.match(mapReviewErrorCodeToMessage('en', 'RATE_LIMITED', 30), /30/);
});

test('PublicReviewPage preserves form values across language switch, defaults consent unchecked, and keeps Privacy Notice accessible', () => {
  const page = readText('src/components/reviews/PublicReviewPage.tsx');

  // Single shared form state with unchecked consent default
  assert.match(page, /consentGiven:\s*false/);
  assert.match(page, /useState<ReviewLanguage>\('en'\)/);
  assert.match(page, /useState<ReviewFormState>\(INITIAL_FORM_STATE\)/);

  // Language switch does NOT reset form state
  assert.match(page, /English \| Kiswahili|copy\.englishLabel[\s\S]*?copy\.kiswahiliLabel/);
  assert.doesNotMatch(page, /setLanguage\([^)]*\);\s*setForm\(/);

  // Prominent consent fieldset positioned immediately above the Submit button
  const consentIndex = page.indexOf('<fieldset');
  const submitIndex = page.indexOf('type="submit"');
  assert.ok(consentIndex > -1, 'Expected consent <fieldset>');
  assert.ok(submitIndex > consentIndex, 'Expected consent <fieldset> before Submit button');

  // Accessible Privacy Notice dialog before submission
  assert.match(page, /role="dialog"/);
  assert.match(page, /aria-modal="true"/);
  assert.match(page, /OWNER_IDENTITY\.email/);

  // No marketing consent, no native alert/confirm/open, no dangerouslySetInnerHTML
  assert.doesNotMatch(page, /marketing/i);
  assert.doesNotMatch(page, /window\.(alert|confirm|open)/);
  assert.doesNotMatch(page, /dangerouslySetInnerHTML/);
});

test('publicClientReviewSubmissionSchema and inspectReviewSubmission enforce consent, validate fields, and strip client-controlled metadata', () => {
  const nowMs = 1_760_000_000_000;

  // Reject missing / false consent with CONSENT_REQUIRED
  const noConsent = inspectReviewSubmission(
    {
      clientName: 'Amina Hassan',
      serviceOrProject: 'Web Application Build',
      reviewText: 'Clear planning, thoughtful design, and reliable delivery throughout.',
      rating: 5,
      consentGiven: false,
      consentLanguage: 'sw',
      formLoadedAtMs: nowMs - 10_000,
    },
    '198.51.100.4',
    nowMs
  );
  assert.equal(noConsent.ok, false);
  if (!noConsent.ok) {
    assert.equal(noConsent.response.httpStatus, 400);
    assert.equal(noConsent.response.body.code, 'CONSENT_REQUIRED');
  }

  // Reject missing serviceOrProject
  assert.equal(
    publicClientReviewSubmissionSchema.safeParse({
      clientName: 'Amina Hassan',
      serviceOrProject: '',
      reviewText: 'Clear planning, thoughtful design, and reliable delivery throughout.',
      consentGiven: true,
      consentLanguage: 'en',
    }).success,
    false
  );

  // Strip forbidden client-supplied privileged fields and force server-side consent metadata
  const maliciousPayload = {
    clientName: '  David Ochieng  ',
    organisation: '  Example Studio  ',
    serviceOrProject: 'Cloud Migration',
    reviewText: 'Smooth migration with zero downtime and crisp documentation for our team.',
    rating: 5,
    consentGiven: true,
    consentLanguage: 'sw',
    formLoadedAtMs: nowMs - 8_000,
    // Attempted privilege escalation / consent spoofing:
    status: 'approved',
    featured: true,
    source: 'owner',
    approvedAt: '2020-01-01T00:00:00.000Z',
    consentAt: '2020-01-01T00:00:00.000Z',
    consentVersion: 'spoofed-v0',
  };

  const accepted = inspectReviewSubmission(maliciousPayload, '203.0.113.10', nowMs);
  assert.equal(accepted.ok, true);
  if (accepted.ok) {
    assert.equal(accepted.data.clientName, 'David Ochieng');
    assert.equal(accepted.data.organisation, 'Example Studio');
    assert.equal(accepted.data.consentGiven, true);
    assert.equal(accepted.data.consentLanguage, 'sw');
    assert.equal(accepted.data.consentVersion, REVIEW_CONSENT_VERSION);
    assert.equal(accepted.data.consentAt, new Date(nowMs).toISOString());
    // Must hash IP and never store raw IP
    assert.notEqual(accepted.data.ipHash, '203.0.113.10');
    assert.match(accepted.data.ipHash, /^[a-f0-9]{16,64}$/);
    // Privileged fields stripped from normalized output
    assert.equal('status' in accepted.data, false);
    assert.equal('featured' in accepted.data, false);
    assert.equal('approvedAt' in accepted.data, false);
    assert.equal('source' in accepted.data, false);
  }
});

test('inspectReviewSubmission rejects honeypot, ultra-fast velocity, and spam content', () => {
  const nowMs = 1_760_000_000_000;
  const base = {
    clientName: 'Valid Client',
    serviceOrProject: 'API Design',
    reviewText: 'Reliable backend delivery with thorough tests and clear communication.',
    rating: 4,
    consentGiven: true,
    consentLanguage: 'en',
  };

  const honeypotHit = inspectReviewSubmission(
    { ...base, website: 'https://spam.example', formLoadedAtMs: nowMs - 10_000 },
    '198.51.100.7',
    nowMs
  );
  assert.equal(honeypotHit.ok, false);
  if (!honeypotHit.ok) assert.equal(honeypotHit.response.body.code, 'SPAM_DETECTED');

  const tooFast = inspectReviewSubmission(
    { ...base, formLoadedAtMs: nowMs - 500 },
    '198.51.100.7',
    nowMs
  );
  assert.equal(tooFast.ok, false);
  if (!tooFast.ok) assert.equal(tooFast.response.body.code, 'SPAM_DETECTED');

  const spamText = inspectReviewSubmission(
    {
      ...base,
      reviewText: 'Buy now free followers! Earn $5000 fast on Telegram https://a.test https://b.test https://c.test',
      formLoadedAtMs: nowMs - 10_000,
    },
    '198.51.100.7',
    nowMs
  );
  assert.equal(spamText.ok, false);
  if (!spamText.ok) assert.equal(spamText.response.body.code, 'SPAM_DETECTED');
});

test('handlePublicReviewSubmission returns 201 pending, enforces rate limiting, and releases slots on persistence failure', async () => {
  const nowMs = 1_760_000_000_000;
  const validBody = {
    clientName: 'Neema Mwangi',
    serviceOrProject: 'Portfolio Architecture',
    reviewText: 'Thoughtful attention to performance, accessibility, and clean structure.',
    rating: 5,
    consentGiven: true,
    consentLanguage: 'sw',
    formLoadedAtMs: nowMs - 12_000,
  };

  const limiter = new SlidingWindowRateLimiter({ maxRequests: 1, windowMs: 60_000 });

  // First attempt fails at DB layer -> must return 502 and release rate-limit slot
  const failedAttempt = await handlePublicReviewSubmission({
    body: validBody,
    ip: '198.51.100.20',
    nowMs,
    rateLimiter: limiter,
    persistFn: async () => ({ configured: true, persisted: false, error: 'db down' }),
  });
  assert.equal(failedAttempt.httpStatus, 502);
  assert.equal(failedAttempt.body.code, 'DATABASE_ERROR');

  // Second attempt succeeds immediately because slot was released
  const okAttempt = await handlePublicReviewSubmission({
    body: validBody,
    ip: '198.51.100.20',
    nowMs: nowMs + 1000,
    rateLimiter: limiter,
    persistFn: async () => ({ configured: true, persisted: true, reviewId: 'uuid-123' }),
  });
  assert.equal(okAttempt.httpStatus, 201);
  assert.equal(okAttempt.body.ok, true);
  assert.equal(okAttempt.body.status, 'pending');
  assert.equal(okAttempt.body.reviewId, 'uuid-123');

  // Third attempt within the window is rate-limited with retryAfterSeconds
  const limited = await handlePublicReviewSubmission({
    body: validBody,
    ip: '198.51.100.20',
    nowMs: nowMs + 2000,
    rateLimiter: limiter,
    persistFn: async () => ({ configured: true, persisted: true, reviewId: 'uuid-456' }),
  });
  assert.equal(limited.httpStatus, 429);
  assert.equal(limited.body.code, 'RATE_LIMITED');
  assert.ok((limited.body.retryAfterSeconds ?? 0) > 0);
});

test('Vercel buildReviewEndpointHandler fails closed with 503 when Upstash Redis is unconfigured', async () => {
  const nowMs = 1_760_000_000_000;
  const handler = buildReviewEndpointHandler({
    env: {
      NODE_ENV: 'production',
      VERCEL: '1',
      APP_URL: 'https://jeffbyron.vercel.app',
    },
    createGuardsFn: () => null,
    nowFn: () => nowMs,
  });

  const res = makeMockRes();
  const mockReq = {
    method: 'POST',
    headers: {
      origin: 'https://jeffbyron.vercel.app',
      host: 'jeffbyron.vercel.app',
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.55',
    },
    body: {
      clientName: 'Grace Wanjiku',
      serviceOrProject: 'Systems Consulting',
      reviewText: 'Clear, pragmatic advice that simplified our deployment workflow.',
      rating: 5,
      consentGiven: true,
      consentLanguage: 'en',
      formLoadedAtMs: nowMs - 10_000,
    },
  } as unknown as VercelLikeRequest;

  await handler(mockReq, res as unknown as VercelLikeResponse);

  assert.equal(res.statusCode, 503);
  assert.equal(res.getJson()?.code, 'BACKEND_UNCONFIGURED');
});

test('migration 0011 enforces pending/rejected statuses, consent checks, immutability trigger, and column-level anon privacy', () => {
  const sql = readText('supabase/migrations/0011_client_reviews_public_submissions.sql');

  // Expanded status check
  assert.match(sql, /'draft', 'pending', 'approved', 'rejected', 'archived'/);

  // Source, consent, and privacy columns
  assert.match(sql, /source\s+text/i);
  assert.match(sql, /consent_given\s+boolean/i);
  assert.match(sql, /consent_language\s+text/i);
  assert.match(sql, /consent_version\s+text/i);
  assert.match(sql, /consent_at\s+timestamptz/i);
  assert.match(sql, /ip_hash\s+text/i);
  assert.match(sql, /spam_score\s+integer/i);
  assert.match(sql, /rejected_at\s+timestamptz/i);

  // Public submission consent & service CHECK constraints
  assert.match(sql, /chk_cms_reviews_public_requires_consent/);
  assert.match(sql, /chk_cms_reviews_public_requires_service/);

  // Immutability trigger blocks silent rewriting of client-submitted feedback
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.guard_cms_review_client_integrity\(\)/);
  assert.match(sql, /SET search_path = ''/);
  assert.match(sql, /OLD\.source = 'public'/);
  assert.match(sql, /ERRCODE = '42501'/);

  // Column-level anon SELECT excludes private/metadata columns and keeps zero anon writes
  assert.match(sql, /REVOKE ALL ON public\.cms_reviews FROM PUBLIC, anon, authenticated;/);
  const anonGrantMatch = sql.match(/GRANT SELECT \(([\s\S]*?)\) ON public\.cms_reviews TO anon;/);
  assert.ok(anonGrantMatch, 'Expected column-level GRANT SELECT to anon');
  const anonCols = anonGrantMatch[1];
  for (const forbiddenCol of ['ip_hash', 'spam_score', 'consent_given', 'consent_language', 'consent_version', 'consent_at', 'rejected_at', 'source']) {
    assert.equal(anonCols.includes(forbiddenCol), false, `anon must NOT be granted SELECT on ${forbiddenCol}`);
  }
  assert.doesNotMatch(sql, /GRANT (INSERT|UPDATE|DELETE) ON public\.cms_reviews TO anon/i);

  // Does not touch migration 0010
  const sql0010 = readText('supabase/migrations/0010_client_reviews.sql');
  assert.match(sql0010, /CHECK \(status IN \('draft', 'approved', 'archived'\)\)/);
});

test('pending and rejected submissions never appear in public review helpers or SnapshotContentRepository', () => {
  const pending = mapReviewRow({
    id: 'p-1',
    client_name: 'Pending Client',
    review_text: 'Waiting for owner moderation before appearing publicly.',
    status: 'pending',
    featured: true,
    source: 'public',
    consent_given: true,
    consent_language: 'sw',
    consent_version: REVIEW_CONSENT_VERSION,
    consent_at: '2026-12-31T10:00:00Z',
  });
  const rejected = mapReviewRow({
    id: 'rj-1',
    client_name: 'Rejected Client',
    review_text: 'Rejected review that must stay hidden from the public widget.',
    status: 'rejected',
    featured: true,
    source: 'public',
    consent_given: true,
    consent_language: 'en',
    consent_version: REVIEW_CONSENT_VERSION,
    consent_at: '2026-12-31T10:05:00Z',
    rejected_at: '2026-12-31T10:15:00Z',
  });

  assert.equal(pending.status, 'pending');
  assert.equal(pending.featured, false);
  assert.equal(pending.source, 'public');
  assert.equal(pending.consentLanguage, 'sw');
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.featured, false);

  const repo = new SnapshotContentRepository(makeSnapshot([pending, rejected]));
  assert.deepEqual(repo.getReviews(), []);
  assert.equal(repo.getFeaturedReview(), undefined);
});

test('CMS moderation UI, routing, Vercel rewrites, and Express server wire /review and /api/reviews safely', () => {
  const panel = readText('src/components/admin/panels/AdminReviewsPanel.tsx');
  const app = readText('src/App.tsx');
  const server = readText('server.ts');
  const vercelJson = JSON.parse(readText('vercel.json')) as {
    rewrites?: Array<{ source: string; destination: string }>;
  };

  // Owner moderation UI
  assert.match(panel, /id: 'pending', label: 'Pending'/);
  assert.match(panel, /id: 'rejected', label: 'Rejected'/);
  assert.match(panel, /Client Submission/);
  assert.match(panel, /Consent recorded/);
  assert.match(panel, /Reject/);
  assert.match(panel, /!isPublicSubmission && \(/);
  assert.match(panel, /Client-submitted feedback is read-only/);
  assert.match(panel, /0011_client_reviews_public_submissions\.sql/);

  // App route does not apply homepage canonical to /review
  assert.match(app, /isReviewPath\(pathname\)/);
  assert.match(app, /if \(adminRoute \|\| reviewRoute\) \{\s*existingCanonical\?\.remove\(\);/);

  // Express exposes /api/reviews and /review
  assert.match(server, /app\.post\('\/api\/reviews'/);
  assert.match(server, /'\/review'/);

  // vercel.json has explicit /review rewrites and NO catch-all rewrite
  const rewriteSources = (vercelJson.rewrites ?? []).map((r) => r.source);
  assert.ok(rewriteSources.includes('/review'));
  assert.ok(rewriteSources.includes('/review/'));
  assert.equal(rewriteSources.includes('/(.*)'), false);
});
