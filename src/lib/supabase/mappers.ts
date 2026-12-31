import { DEFAULT_ASSISTANT_CONFIG } from '../../cms/assistantDefaults';
import {
  AchievementRecord,
  AssistantConfigRecord,
  AssistantFaqRecord,
  AuditLogRecord,
  CMSCollectionName,
  ClientReviewRecord,
  ClientReviewSource,
  ClientReviewStatus,
  CommunityActivityRecord,
  CommunityActivityType,
  ContactChannel,
  ContactEnquiryRecord,
  ContactEnquiryStatus,
  ContactInformationRecord,
  ContactPreferences,
  DesktopAppConfigRecord,
  ExperienceRecord,
  MediaAssetRecord,
  ProfessionalLink,
  ProfileRecord,
  ProjectCodeHighlight,
  ProjectDiagram,
  ProjectDocSection,
  ProjectDocumentationRecord,
  ProjectHardwareComponent,
  ProjectKind,
  ProjectRecord,
  ProjectReference,
  PublicationStatus,
  SpecialtyRecord,
} from '../../cms/schema';
import { OSAppCategory, OSAppId } from '../../os/types';

export function mapMediaRow(row: Record<string, unknown>): MediaAssetRecord {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    url: String(row.url ?? ''),
    alt: String(row.alt ?? ''),
    mimeType: String(row.mime_type ?? 'application/octet-stream'),
    storageBucket:
      row.storage_bucket === 'portfolio-media' || row.storage_bucket === 'portfolio-private'
        ? row.storage_bucket
        : undefined,
    storagePath: row.storage_path ? String(row.storage_path) : undefined,
    fileSizeBytes: typeof row.file_size_bytes === 'number' ? row.file_size_bytes : undefined,
    visibility: row.visibility === 'private' ? 'private' : 'public',
    aspectRatio: (row.aspect_ratio as MediaAssetRecord['aspectRatio']) ?? 'auto',
    width: typeof row.width === 'number' ? row.width : undefined,
    height: typeof row.height === 'number' ? row.height : undefined,
    caption: row.caption ? String(row.caption) : undefined,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapProfileRow(row: Record<string, unknown>): ProfileRecord {
  return {
    id: String(row.id ?? 'profile-primary'),
    fullName: String(row.full_name ?? ''),
    alias: String(row.alias ?? ''),
    headline: String(row.headline ?? ''),
    philosophy: String(row.philosophy ?? ''),
    summary: String(row.summary ?? ''),
    biography: row.biography ? String(row.biography) : undefined,
    avatarAssetId: row.avatar_asset_id ? String(row.avatar_asset_id) : '',
    locationLabel: row.location_label ? String(row.location_label) : undefined,
    professionalLinks: Array.isArray(row.professional_links)
      ? (row.professional_links as ProfessionalLink[])
      : [],
    mediaAssetIds: Array.isArray(row.media_asset_ids)
      ? (row.media_asset_ids as string[])
      : [],
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapSpecialtyRow(row: Record<string, unknown>): SpecialtyRecord {
  return {
    id: String(row.id),
    appId: String(row.app_id) as OSAppId,
    slug: String(row.slug),
    title: String(row.title),
    summary: String(row.summary),
    focusAreas: Array.isArray(row.focus_areas) ? (row.focus_areas as string[]) : [],
    categories: Array.isArray(row.categories) ? (row.categories as string[]) : [],
    order: Number(row.sort_order ?? 0),
    published: Boolean(row.published),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapProjectRow(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    summary: String(row.summary),
    specialtyId: String(row.specialty_id),
    appId: String(row.app_id) as OSAppId,
    kind: (row.kind as ProjectKind) ?? 'project',
    category: row.category ? String(row.category) : undefined,
    experimentStatus: (row.experiment_status as ProjectRecord['experimentStatus']) ?? undefined,
    technicalNotes: row.technical_notes ? String(row.technical_notes) : undefined,
    status: (row.status as PublicationStatus) ?? 'draft',
    featured: Boolean(row.featured),
    coverAssetId: row.cover_asset_id ? String(row.cover_asset_id) : undefined,
    galleryAssetIds: Array.isArray(row.gallery_asset_ids)
      ? (row.gallery_asset_ids as string[])
      : [],
    technologies: Array.isArray(row.technologies) ? (row.technologies as string[]) : [],
    repositoryUrl: row.repository_url ? String(row.repository_url) : undefined,
    liveUrl: row.live_url ? String(row.live_url) : undefined,
    demoUrl: row.demo_url ? String(row.demo_url) : undefined,
    publishedAt: row.published_at ? String(row.published_at) : undefined,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapDocumentationRow(row: Record<string, unknown>): ProjectDocumentationRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    overview: String(row.overview ?? ''),
    problem: row.problem ? String(row.problem) : undefined,
    objectives: Array.isArray(row.objectives) ? (row.objectives as string[]) : [],
    technologies: Array.isArray(row.technologies) ? (row.technologies as string[]) : [],
    architecture: row.architecture ? String(row.architecture) : undefined,
    architectureNotes: String(row.architecture_notes ?? ''),
    implementation: row.implementation ? String(row.implementation) : undefined,
    challenges: row.challenges ? String(row.challenges) : undefined,
    results: row.results ? String(row.results) : undefined,
    lessons: row.lessons ? String(row.lessons) : undefined,
    diagrams: Array.isArray(row.diagrams) ? (row.diagrams as ProjectDiagram[]) : [],
    references: Array.isArray(row.references_list)
      ? (row.references_list as ProjectReference[])
      : [],
    codeHighlights: Array.isArray(row.code_highlights)
      ? (row.code_highlights as ProjectCodeHighlight[])
      : [],
    hardwareComponents: Array.isArray(row.hardware_components)
      ? (row.hardware_components as ProjectHardwareComponent[])
      : [],
    sections: Array.isArray(row.sections) ? (row.sections as ProjectDocSection[]) : [],
    mediaAssetIds: Array.isArray(row.media_asset_ids)
      ? (row.media_asset_ids as string[])
      : [],
    galleryAssetIds: Array.isArray(row.gallery_asset_ids)
      ? (row.gallery_asset_ids as string[])
      : [],
    repositoryUrl: row.repository_url ? String(row.repository_url) : undefined,
    demoUrl: row.demo_url ? String(row.demo_url) : undefined,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapExperienceRow(row: Record<string, unknown>): ExperienceRecord {
  return {
    id: String(row.id),
    role: String(row.role),
    organization: String(row.organization),
    periodLabel: String(row.period_label),
    startDate: row.start_date ? String(row.start_date) : undefined,
    endDate: row.end_date ? String(row.end_date) : undefined,
    isCurrent: Boolean(row.is_current),
    summary: String(row.summary),
    highlights: Array.isArray(row.highlights) ? (row.highlights as string[]) : [],
    order: Number(row.sort_order ?? 0),
    published: Boolean(row.published),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapAchievementRow(row: Record<string, unknown>): AchievementRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    issuerOrContext: row.issuer_or_context ? String(row.issuer_or_context) : undefined,
    dateLabel: row.date_label ? String(row.date_label) : undefined,
    summary: String(row.summary),
    verificationUrl: row.verification_url ? String(row.verification_url) : undefined,
    mediaAssetIds: Array.isArray(row.media_asset_ids)
      ? (row.media_asset_ids as string[])
      : [],
    videoUrl: row.video_url ? String(row.video_url) : undefined,
    featured: Boolean(row.featured),
    order: Number(row.sort_order ?? 0),
    published: Boolean(row.published),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapCommunityRow(row: Record<string, unknown>): CommunityActivityRecord {
  return {
    id: String(row.id),
    activityType: String(row.activity_type) as CommunityActivityType,
    title: String(row.title),
    organizationOrVenue: row.organization_or_venue
      ? String(row.organization_or_venue)
      : undefined,
    roleLabel: row.role_label ? String(row.role_label) : undefined,
    dateLabel: String(row.date_label),
    summary: String(row.summary),
    impactNotes: row.impact_notes ? String(row.impact_notes) : undefined,
    participantsOrReach: row.participants_or_reach
      ? String(row.participants_or_reach)
      : undefined,
    mediaAssetIds: Array.isArray(row.media_asset_ids)
      ? (row.media_asset_ids as string[])
      : [],
    videoUrl: row.video_url ? String(row.video_url) : undefined,
    externalUrl: row.external_url ? String(row.external_url) : undefined,
    featured: Boolean(row.featured),
    order: Number(row.sort_order ?? 0),
    status: (row.status as PublicationStatus) ?? (row.published ? 'published' : 'draft'),
    published: Boolean(row.published),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapContactRow(row: Record<string, unknown>): ContactInformationRecord {
  return {
    id: String(row.id ?? 'contact-primary'),
    primaryEmail: String(row.primary_email ?? ''),
    inquiryTopics: Array.isArray(row.inquiry_topics) ? (row.inquiry_topics as string[]) : [],
    availabilityNote: String(row.availability_note ?? ''),
    channels: Array.isArray(row.channels) ? (row.channels as ContactChannel[]) : [],
    preferences:
      row.preferences && typeof row.preferences === 'object'
        ? (row.preferences as ContactPreferences)
        : undefined,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapAssistantRow(row: Record<string, unknown>): AssistantConfigRecord {
  const faqs = Array.isArray(row.faqs) ? (row.faqs as AssistantFaqRecord[]) : [];
  return {
    id: String(row.id ?? 'assistant-primary'),
    enabled: row.enabled !== false,
    name: String(row.name ?? DEFAULT_ASSISTANT_CONFIG.name),
    greeting: String(row.greeting ?? DEFAULT_ASSISTANT_CONFIG.greeting),
    faqs: faqs.filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string'),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapDesktopAppRow(row: Record<string, unknown>): DesktopAppConfigRecord {
  const defaultSize =
    row.default_size && typeof row.default_size === 'object'
      ? (row.default_size as { width: number; height: number })
      : { width: 760, height: 520 };
  const defaultOffset =
    row.default_position_offset && typeof row.default_position_offset === 'object'
      ? (row.default_position_offset as { x: number; y: number })
      : { x: 280, y: 70 };

  return {
    appId: String(row.app_id) as OSAppId,
    title: String(row.title),
    shortLabel: String(row.short_label),
    subtitle: String(row.subtitle),
    iconKey: row.icon_key ? String(row.icon_key) : undefined,
    category: String(row.category) as OSAppCategory,
    order: Number(row.sort_order ?? 0),
    enabled: Boolean(row.enabled),
    showOnDesktop: Boolean(row.show_on_desktop),
    pinnedToTaskbar: Boolean(row.pinned_to_taskbar),
    pinnedToStart: Boolean(row.pinned_to_start),
    defaultSize,
    defaultPositionOffset: defaultOffset,
    cmsCollectionKey: String(row.cms_collection_key) as CMSCollectionName,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapAuditLogRow(row: Record<string, unknown>): AuditLogRecord {
  return {
    id: String(row.id),
    actorId: row.actor_id ? String(row.actor_id) : null,
    action: String(row.action),
    collection: String(row.collection),
    recordId: String(row.record_id),
    summary: String(row.summary),
    createdAt: String(row.created_at),
  };
}

export function mapContactEnquiryRow(row: Record<string, unknown>): ContactEnquiryRecord {
  return {
    id: String(row.id),
    senderName: String(row.sender_name ?? ''),
    senderEmail: String(row.sender_email ?? ''),
    topic: String(row.topic ?? 'General'),
    message: String(row.message ?? ''),
    status: (row.status as ContactEnquiryStatus) ?? 'new',
    spamScore: Number(row.spam_score ?? 0),
    emailDispatchStatus:
      row.email_dispatch_status === 'sent' || row.email_dispatch_status === 'failed'
        ? row.email_dispatch_status
        : 'not_configured',
    emailProviderId: row.email_provider_id ? String(row.email_provider_id) : undefined,
    adminNotes: row.admin_notes ? String(row.admin_notes) : undefined,
    readAt: row.read_at ? String(row.read_at) : undefined,
    archivedAt: row.archived_at ? String(row.archived_at) : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function mapReviewRow(row: Record<string, unknown>): ClientReviewRecord {
  const rawStatus = String(row.status ?? 'draft');
  const status: ClientReviewStatus =
    rawStatus === 'approved' ||
    rawStatus === 'pending' ||
    rawStatus === 'rejected' ||
    rawStatus === 'archived'
      ? rawStatus
      : 'draft';

  const source: ClientReviewSource | undefined =
    row.source === 'public' || row.source === 'owner' ? row.source : undefined;

  const consentLanguage: 'en' | 'sw' | undefined =
    row.consent_language === 'en' || row.consent_language === 'sw'
      ? row.consent_language
      : undefined;

  const rawRating = row.rating;
  const parsedRating =
    typeof rawRating === 'number' && Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5
      ? rawRating
      : typeof rawRating === 'string' && /^[1-5]$/.test(rawRating.trim())
        ? Number(rawRating.trim())
        : null;

  return {
    id: String(row.id),
    clientName: String(row.client_name ?? ''),
    organisation: row.organisation ? String(row.organisation) : undefined,
    serviceOrProject: row.service_or_project ? String(row.service_or_project) : undefined,
    reviewText: String(row.review_text ?? ''),
    rating: parsedRating,
    status,
    featured: status === 'approved' && Boolean(row.featured),
    order:
      typeof row.sort_order === 'number' && Number.isFinite(row.sort_order)
        ? row.sort_order
        : Number(row.sort_order ?? 0) || 0,
    source,
    consentGiven: typeof row.consent_given === 'boolean' ? row.consent_given : undefined,
    consentLanguage,
    consentVersion: row.consent_version ? String(row.consent_version) : undefined,
    consentAt: row.consent_at ? String(row.consent_at) : undefined,
    spamScore: typeof row.spam_score === 'number' && Number.isFinite(row.spam_score) ? row.spam_score : undefined,
    rejectedAt: row.rejected_at ? String(row.rejected_at) : undefined,
    approvedAt: row.approved_at ? String(row.approved_at) : undefined,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}
