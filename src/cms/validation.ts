import { z } from 'zod';

const SAFE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeChannelHref(value: string): boolean {
  if (value.startsWith('mailto:')) {
    const emailPart = value.slice('mailto:'.length).trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailPart);
  }
  return isSafeHttpUrl(value);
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
  professionalLinks: z.array(professionalLinkSchema).default([]),
  mediaAssetIds: z.array(z.string().trim().min(1)).default([]),
});

export const specialtySchema = z.object({
  id: z.string().trim().min(1),
  appId: z.string().trim().min(1),
  slug: z.string().trim().regex(SAFE_SLUG_REGEX, 'Slug must be lowercase kebab-case.'),
  title: z.string().trim().min(2, 'Title is required').max(140),
  summary: z.string().trim().min(5, 'Description is required').max(600),
  focusAreas: z.array(z.string().trim().min(1).max(100)).default([]),
  categories: z.array(z.string().trim().min(1).max(100)).default([]),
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
  galleryAssetIds: z.array(z.string().trim().min(1)).default([]),
  technologies: z.array(z.string().trim().min(1).max(80)).default([]),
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
  objectives: z.array(z.string().trim().min(1).max(500)).default([]),
  technologies: z.array(z.string().trim().min(1).max(80)).default([]),
  architecture: z.string().trim().max(20000).optional(),
  architectureNotes: z.string().trim().max(20000).default(''),
  implementation: z.string().trim().max(25000).optional(),
  challenges: z.string().trim().max(15000).optional(),
  results: z.string().trim().max(15000).optional(),
  lessons: z.string().trim().max(15000).optional(),
  diagrams: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        title: z.string().trim().min(1).max(200),
        url: safeHttpUrlSchema,
        caption: z.string().trim().max(400).optional(),
      })
    )
    .default([]),
  references: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        label: z.string().trim().min(1).max(200),
        url: safeHttpUrlSchema,
      })
    )
    .default([]),
  codeHighlights: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        title: z.string().trim().min(1).max(200),
        language: z.string().trim().min(1).max(40),
        snippet: z.string().min(1).max(20000),
        caption: z.string().trim().max(400).optional(),
      })
    )
    .default([]),
  hardwareComponents: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        name: z.string().trim().min(1).max(160),
        specification: z.string().trim().min(1).max(240),
        role: z.string().trim().max(240).optional(),
      })
    )
    .default([]),
  sections: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        heading: z.string().trim().min(1).max(200),
        bodyMarkdown: z.string().trim().min(1).max(25000),
        order: z.number().int().min(0).max(999),
      })
    )
    .default([]),
  mediaAssetIds: z.array(z.string().trim().min(1)).default([]),
  galleryAssetIds: z.array(z.string().trim().min(1)).default([]),
  repositoryUrl: optionalSafeUrlSchema,
  demoUrl: optionalSafeUrlSchema,
});

export const experienceSchema = z.object({
  id: z.string().trim().min(1),
  role: z.string().trim().min(2, 'Role is required').max(180),
  organization: z.string().trim().min(2, 'Organization is required').max(180),
  periodLabel: z.string().trim().min(2, 'Period label is required').max(120),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
  isCurrent: z.boolean().default(false),
  summary: z.string().trim().min(5, 'Description is required').max(3000),
  highlights: z.array(z.string().trim().min(1).max(400)).default([]),
  order: z.number().int().min(0).max(999),
  published: z.boolean(),
});

export const achievementSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(2, 'Title is required').max(200),
  issuerOrContext: z.string().trim().max(200).optional(),
  dateLabel: z.string().trim().max(100).optional(),
  summary: z.string().trim().min(5, 'Summary is required').max(2000),
  verificationUrl: optionalSafeUrlSchema,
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
  mediaAssetIds: z.array(z.string().trim().min(1)).default([]),
  externalUrl: optionalSafeUrlSchema,
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
  published: z.boolean(),
});

export const contactInformationSchema = z.object({
  id: z.string().trim().min(1),
  primaryEmail: z.string().trim().email('Primary email must be valid.'),
  inquiryTopics: z.array(z.string().trim().min(1).max(80)).min(1),
  availabilityNote: z.string().trim().min(4).max(1000),
  channels: z.array(
    z.object({
      id: z.string().trim().min(1),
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
  ),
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
