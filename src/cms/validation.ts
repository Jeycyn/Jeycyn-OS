import { z } from 'zod';

const SAFE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SAFE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isSafeHttpUrl(value: string): boolean {
  if (!value || /[\s\x00-\x1f\x7f]/.test(value)) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname) return false;
    return true;
  } catch {
    return false;
  }
}

export function isSafeChannelHref(value: string): boolean {
  if (value.startsWith('mailto:')) {
    const emailPart = value.slice('mailto:'.length).trim();
    return SAFE_EMAIL_REGEX.test(emailPart);
  }
  return isSafeHttpUrl(value);
}

export function sanitizeHttpUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeHttpUrl(trimmed) ? trimmed : undefined;
}

export function sanitizeChannelHref(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeChannelHref(trimmed) ? trimmed : undefined;
}

/**
 * Allows https:, http:, and safe single-leading-slash relative paths (blocks protocol-relative //,
 * backslashes, traversal segments including %2e%2e, control chars, javascript:, vbscript:, and data:).
 * Optional allowBlob is strictly for local file previews.
 */
export function sanitizeMediaSrc(
  value?: string | null,
  options?: { allowBlob?: boolean }
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (trimmed.includes('\\')) return undefined;
    if (/(?:^|\/)\.\.(?:\/|$|\?|#)/.test(trimmed)) return undefined;
    try {
      const decoded = decodeURIComponent(trimmed);
      if (decoded.includes('\\') || /(?:^|\/)\.\.(?:\/|$|\?|#)/.test(decoded)) {
        return undefined;
      }
    } catch {
      return undefined;
    }
    return trimmed;
  }
  if (options?.allowBlob && trimmed.startsWith('blob:')) {
    return trimmed;
  }
  return isSafeHttpUrl(trimmed) ? trimmed : undefined;
}

export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

const optionalIsoDateSchema = z
  .string()
  .trim()
  .optional()
  .refine((val) => !val || isValidIsoCalendarDate(val), {
    message: 'Date must be a valid YYYY-MM-DD calendar date.',
  });

export function sanitizeMailtoHref(
  email?: string | null,
  params?: { subject?: string; body?: string }
): string | undefined {
  if (!email) return undefined;
  const trimmed = email.trim();
  if (!SAFE_EMAIL_REGEX.test(trimmed)) return undefined;
  const base = `mailto:${trimmed}`;
  if (!params?.subject && !params?.body) return base;
  const qs = new URLSearchParams();
  if (params.subject) qs.set('subject', params.subject);
  if (params.body) qs.set('body', params.body);
  return `${base}?${qs.toString()}`;
}

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const optionalSafeUrlSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || isSafeHttpUrl(val), {
    message: 'URL must start with https:// or http:// (javascript:/data: links are blocked).',
  })
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

const safeHttpUrlSchema = z.string().trim().refine(isSafeHttpUrl, {
  message: 'URL must use https:// or http:// protocol.',
});

export function isSafeHttpsMp4Url(value: string): boolean {
  if (!isSafeHttpUrl(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.pathname.toLowerCase().endsWith('.mp4');
  } catch {
    return false;
  }
}

const optionalSafeMp4UrlSchema = z
  .string()
  .trim()
  .max(500, 'Video URL must be 500 characters or fewer.')
  .refine((val) => val === '' || isSafeHttpsMp4Url(val), {
    message: 'Video URL must be an https:// link ending in .mp4.',
  })
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

export const professionalLinkSchema = z.object({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1, 'Link label is required').max(80),
  handleOrDomain: z.string().trim().min(1, 'Handle or domain is required').max(120),
  url: safeHttpUrlSchema,
  category: z.enum(['code', 'research', 'social', 'writing', 'cv', 'other']).optional(),
});

export const profileSchema = z.object({
  id: z.string().trim().min(1),
  fullName: z.string().trim().min(2, 'Full name is required').max(160),
  alias: z.string().trim().min(1, 'Alias is required').max(120),
  headline: z.string().trim().min(2, 'Headline is required').max(220),
  philosophy: z.string().trim().min(2, 'Philosophy is required').max(220),
  summary: z.string().trim().min(10, 'Summary must be at least 10 characters').max(2000),
  biography: z.string().trim().max(12000).optional(),
  avatarAssetId: z.string().trim().optional().default(''),
  locationLabel: z.string().trim().max(140).optional(),
  professionalLinks: z.array(professionalLinkSchema).max(25).default([]),
  mediaAssetIds: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
});

export const specialtySchema = z.object({
  id: z.string().trim().min(1).max(120),
  appId: z.string().trim().min(1).max(80),
  slug: z.string().trim().regex(SAFE_SLUG_REGEX, 'Slug must be lowercase kebab-case.'),
  title: z.string().trim().min(2, 'Title is required').max(140),
  summary: z.string().trim().min(5, 'Description is required').max(600),
  focusAreas: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  categories: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  order: z.number().int().min(0).max(999),
  published: z.boolean(),
});

export const projectSchema = z.object({
  id: z.string().trim().min(1),
  slug: z.string().trim().regex(SAFE_SLUG_REGEX, 'Slug must be lowercase alphanumeric with hyphens.'),
  title: z.string().trim().min(2, 'Project title is required').max(200),
  summary: z.string().trim().min(10, 'Summary must be at least 10 characters').max(2000),
  specialtyId: z.string().trim().min(1, 'Specialty is required'),
  appId: z.string().trim().min(1, 'Target application is required'),
  kind: z.enum(['project', 'experiment', 'research', 'investigation']).default('project'),
  category: z.string().trim().max(120).optional(),
  experimentStatus: z.enum(['active', 'prototype', 'paused', 'completed']).optional(),
  technicalNotes: z.string().trim().max(8000).optional(),
  status: z.enum(['draft', 'published', 'archived']),
  featured: z.boolean().default(false),
  coverAssetId: z.string().trim().optional(),
  galleryAssetIds: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  technologies: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
  repositoryUrl: optionalSafeUrlSchema,
  liveUrl: optionalSafeUrlSchema,
  demoUrl: optionalSafeUrlSchema,
  publishedAt: z.string().trim().optional(),
});

export const projectDocumentationSchema = z.object({
  id: z.string().trim().min(1),
  projectId: z.string().trim().min(1, 'Associated project is required'),
  overview: z.string().trim().max(15000).default(''),
  problem: z.string().trim().max(15000).optional(),
  objectives: z.array(z.string().trim().min(1).max(500)).max(40).default([]),
  technologies: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
  architecture: z.string().trim().max(20000).optional(),
  architectureNotes: z.string().trim().max(20000).default(''),
  implementation: z.string().trim().max(25000).optional(),
  challenges: z.string().trim().max(15000).optional(),
  results: z.string().trim().max(15000).optional(),
  lessons: z.string().trim().max(15000).optional(),
  diagrams: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        title: z.string().trim().min(1).max(200),
        url: safeHttpUrlSchema,
        caption: z.string().trim().max(400).optional(),
      })
    )
    .max(30)
    .default([]),
  references: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        label: z.string().trim().min(1).max(200),
        url: safeHttpUrlSchema,
      })
    )
    .max(50)
    .default([]),
  codeHighlights: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        title: z.string().trim().min(1).max(200),
        language: z.string().trim().min(1).max(40),
        snippet: z.string().min(1).max(20000),
        caption: z.string().trim().max(400).optional(),
      })
    )
    .max(30)
    .default([]),
  hardwareComponents: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        name: z.string().trim().min(1).max(160),
        specification: z.string().trim().min(1).max(240),
        role: z.string().trim().max(240).optional(),
      })
    )
    .max(50)
    .default([]),
  sections: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        heading: z.string().trim().min(1).max(200),
        bodyMarkdown: z.string().trim().min(1).max(25000),
        order: z.number().int().min(0).max(999),
      })
    )
    .max(40)
    .default([]),
  mediaAssetIds: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  galleryAssetIds: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  repositoryUrl: optionalSafeUrlSchema,
  demoUrl: optionalSafeUrlSchema,
});

export const experienceSchema = z
  .object({
    id: z.string().trim().min(1).max(120),
    role: z.string().trim().min(2, 'Role is required').max(180),
    organization: z.string().trim().min(2, 'Organization is required').max(180),
    periodLabel: z.string().trim().min(2, 'Period label is required').max(120),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    isCurrent: z.boolean().default(false),
    summary: z.string().trim().min(5, 'Description is required').max(3000),
    highlights: z.array(z.string().trim().min(1).max(400)).max(30).default([]),
    order: z.number().int().min(0).max(999),
    published: z.boolean(),
  })
  .refine(
    (exp) => exp.isCurrent || !exp.startDate || !exp.endDate || exp.startDate <= exp.endDate,
    {
      message: 'End date must be on or after start date.',
      path: ['endDate'],
    }
  );

export const achievementSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(2, 'Title is required').max(200),
  issuerOrContext: z.string().trim().max(200).optional(),
  dateLabel: z.string().trim().max(100).optional(),
  summary: z.string().trim().min(5, 'Summary is required').max(2000),
  verificationUrl: optionalSafeUrlSchema,
  mediaAssetIds: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  videoUrl: optionalSafeMp4UrlSchema,
  featured: z.boolean().default(false),
  order: z.number().int().min(0).max(999),
  published: z.boolean(),
});

export const communityActivitySchema = z.object({
  id: z.string().trim().min(1),
  activityType: z.enum([
    'education',
    'event',
    'collaboration',
    'mentorship',
    'talk',
    'open-source',
    'writing',
  ]),
  title: z.string().trim().min(2, 'Title is required').max(200),
  organizationOrVenue: z.string().trim().max(200).optional(),
  roleLabel: z.string().trim().max(140).optional(),
  dateLabel: z.string().trim().min(2, 'Event date is required').max(100),
  summary: z.string().trim().min(10, 'Description is required').max(3000),
  impactNotes: z.string().trim().max(6000).optional(),
  participantsOrReach: z.string().trim().max(200).optional(),
  mediaAssetIds: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  videoUrl: optionalSafeMp4UrlSchema,
  externalUrl: optionalSafeUrlSchema,
  featured: z.boolean().default(false),
  order: z.number().int().min(0).max(999).default(0),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
  published: z.boolean(),
});

export const contactInformationSchema = z.object({
  id: z.string().trim().min(1).max(120),
  primaryEmail: z.string().trim().email('Primary email must be valid.').max(200),
  inquiryTopics: z.array(z.string().trim().min(1).max(80)).min(1).max(25),
  availabilityNote: z.string().trim().min(4).max(1000),
  channels: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(120),
        label: z.string().trim().min(1).max(80),
        value: z.string().trim().min(1).max(200),
        href: z
          .string()
          .trim()
          .refine((val) => val === '' || isSafeChannelHref(val), {
            message: 'Channel link must be https://, http://, or mailto:.',
          })
          .optional()
          .transform((val) => (val && val.length > 0 ? val : undefined)),
      })
    )
    .max(20),
  preferences: z
    .object({
      acceptInquiries: z.boolean().optional(),
      preferredChannel: z.string().trim().max(80).optional(),
      responseWindowNote: z.string().trim().max(240).optional(),
    })
    .optional(),
});

export const desktopAppConfigSchema = z.object({
  appId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(80),
  shortLabel: z.string().trim().min(1).max(40),
  subtitle: z.string().trim().min(1).max(220),
  iconKey: z.string().trim().min(1).max(60).optional(),
  category: z.enum(['identity', 'specialty', 'archive', 'communication', 'system']),
  order: z.number().int().min(0).max(999),
  enabled: z.boolean(),
  showOnDesktop: z.boolean(),
  pinnedToTaskbar: z.boolean(),
  pinnedToStart: z.boolean(),
  defaultSize: z.object({
    width: z.number().int().min(320).max(1600),
    height: z.number().int().min(280).max(1200),
  }),
  defaultPositionOffset: z.object({
    x: z.number().int().min(0).max(1200),
    y: z.number().int().min(0).max(900),
  }),
});

export const mediaMetadataSchema = z.object({
  title: z.string().trim().min(1, 'Asset title is required').max(200),
  alt: z.string().trim().max(400).default(''),
  caption: z.string().trim().max(600).optional(),
  aspectRatio: z.enum(['1:1', '4:3', '16:9', '9:16', 'auto']).default('auto'),
});

export const contactEnquirySubmissionSchema = z.object({
  senderName: z
    .string()
    .trim()
    .min(2, 'Enter your name (at least 2 characters).')
    .max(140, 'Name must be 140 characters or fewer.'),
  senderEmail: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .max(200, 'Email address is too long.'),
  topic: z
    .string()
    .trim()
    .min(1, 'Select an inquiry topic.')
    .max(100, 'Topic must be 100 characters or fewer.'),
  message: z
    .string()
    .trim()
    .min(15, 'Provide at least 15 characters describing your inquiry.')
    .max(5000, 'Message cannot exceed 5,000 characters.'),
  website: z.string().max(200).optional().default(''),
  formLoadedAtMs: z.number().finite().optional(),
  idempotencyKey: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{16,80}$/, 'Invalid idempotency key format.')
    .optional(),
});

export const contactEnquiryUpdateSchema = z.object({
  status: z.enum(['new', 'read', 'in_progress', 'replied', 'archived']),
  adminNotes: z.string().trim().max(3000).optional(),
});

const ASSISTANT_ACTION_APP_IDS = [
  'profile',
  'software-lab',
  'cloud-studio',
  'ai-lab',
  'robotics-lab',
  'security-centre',
  'projects',
  'experiments',
  'community',
  'contact',
] as const;

export const assistantFaqSchema = z.object({
  id: z.string().trim().min(1),
  question: z.string().trim().min(3, 'Question is too short.').max(160, 'Keep the question under 160 characters.'),
  answer: z.string().trim().min(3, 'Answer is too short.').max(1200, 'Keep the answer under 1200 characters.'),
  actionAppId: z
    .enum(ASSISTANT_ACTION_APP_IDS)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  actionLabel: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export const assistantConfigSchema = z.object({
  id: z.string().trim().min(1).default('assistant-primary'),
  enabled: z.boolean(),
  name: z.string().trim().min(1, 'Give the assistant a name.').max(40),
  greeting: z.string().trim().min(1, 'Add a greeting.').max(400),
  faqs: z.array(assistantFaqSchema).max(12, 'Keep it to 12 questions or fewer.'),
});

const optionalTrimmedText = (max: number, label: string) =>
  z
    .string()
    .nullable()
    .optional()
    .transform((v) => {
      if (typeof v !== 'string') return undefined;
      const trimmed = v.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    })
    .refine((v) => v === undefined || v.length <= max, `${label} must be ${max} characters or fewer.`);

export const clientReviewSchema = z
  .object({
    id: z.string().uuid('Invalid review identifier.').optional(),
    clientName: z
      .string()
      .trim()
      .min(2, 'Enter the client name (at least 2 characters).')
      .max(120, 'Client name must be 120 characters or fewer.'),
    organisation: optionalTrimmedText(120, 'Organisation'),
    serviceOrProject: optionalTrimmedText(120, 'Service or project'),
    reviewText: z
      .string()
      .trim()
      .min(15, 'Enter a review of at least 15 characters.')
      .max(2000, 'Review text must be 2,000 characters or fewer.'),
    rating: z
      .number()
      .nullable()
      .optional()
      .transform((v) => (v === undefined || v === null ? null : v))
      .refine(
        (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 5),
        'Rating must be a whole number between 1 and 5.'
      ),
    status: z.enum(['draft', 'pending', 'approved', 'rejected', 'archived']).default('draft'),
    featured: z.boolean().default(false),
    order: z
      .number()
      .int('Display order must be a whole number.')
      .min(0, 'Display order cannot be negative.')
      .max(9999, 'Display order must be 9,999 or lower.')
      .default(0),
  })
  .refine((value) => !value.featured || value.status === 'approved', {
    message: 'Only approved reviews can be marked as featured.',
    path: ['featured'],
  });

export type ClientReviewInput = z.infer<typeof clientReviewSchema>;

/**
 * Public review submission schema used by /api/reviews.
 * Intentionally strips any client-supplied status, featured, approval timestamps,
 * source, or server-managed consent timestamps.
 */
export const publicClientReviewSubmissionSchema = z.object({
  clientName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(120, 'Display name must be 120 characters or fewer.'),
  organisation: optionalTrimmedText(120, 'Organisation'),
  serviceOrProject: z
    .string()
    .trim()
    .min(2, 'Service or project must be at least 2 characters.')
    .max(120, 'Service or project must be 120 characters or fewer.'),
  reviewText: z
    .string()
    .trim()
    .min(15, 'Review must be at least 15 characters.')
    .max(2000, 'Review must be 2,000 characters or fewer.'),
  rating: z
    .number()
    .nullable()
    .optional()
    .transform((v) => (v === undefined || v === null ? null : v))
    .refine(
      (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 5),
      'Rating must be a whole number between 1 and 5.'
    ),
  consentGiven: z.literal(true, {
    message: 'Publication consent is required before submitting a review.',
  }),
  consentLanguage: z.enum(['en', 'sw']),
  website: z.string().max(200).optional().default(''),
  formLoadedAtMs: z.number().finite().optional(),
  idempotencyKey: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{16,80}$/, 'Invalid idempotency key format.')
    .optional(),
});

export type PublicClientReviewSubmissionInput = z.infer<
  typeof publicClientReviewSubmissionSchema
>;
