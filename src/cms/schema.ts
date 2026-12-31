import { OSAppCategory, OSAppId } from '../os/types';

export type CMSCollectionName =
  | 'profile'
  | 'specialties'
  | 'projects'
  | 'project_documentation'
  | 'media_assets'
  | 'experience'
  | 'achievements'
  | 'community_activities'
  | 'contact_information'
  | 'desktop_app_config';

export type CMSRepositoryStatus = 'ready' | 'loading' | 'error';

export interface MediaAssetRecord {
  id: string;
  title: string;
  url: string;
  alt: string;
  mimeType: string;
  storageBucket?: 'portfolio-media' | 'portfolio-private';
  storagePath?: string;
  fileSizeBytes?: number;
  visibility?: 'public' | 'private';
  aspectRatio: '1:1' | '4:3' | '16:9' | '9:16' | 'auto';
  width?: number;
  height?: number;
  caption?: string;
  updatedAt: string;
}

export interface ProfessionalLink {
  id: string;
  label: string;
  handleOrDomain: string;
  url: string;
  category?: 'code' | 'research' | 'social' | 'writing' | 'cv' | 'other';
}

export interface AchievementRecord {
  id: string;
  title: string;
  issuerOrContext?: string;
  dateLabel?: string;
  summary: string;
  verificationUrl?: string;
  mediaAssetIds?: string[];
  videoUrl?: string;
  featured?: boolean;
  order: number;
  published: boolean;
  updatedAt: string;
}

export interface ProfileRecord {
  id: string;
  fullName: string;
  alias: string;
  headline: string;
  philosophy: string;
  summary: string;
  biography?: string;
  avatarAssetId: string;
  locationLabel?: string;
  professionalLinks?: ProfessionalLink[];
  mediaAssetIds?: string[];
  updatedAt: string;
}

export interface SpecialtyRecord {
  id: string;
  appId: OSAppId;
  slug: string;
  title: string;
  summary: string;
  focusAreas: string[];
  categories?: string[];
  order: number;
  published: boolean;
  updatedAt: string;
}

export type ProjectKind = 'project' | 'experiment' | 'research' | 'investigation';
export type ExperimentStatus = 'active' | 'prototype' | 'paused' | 'completed';
export type PublicationStatus = 'draft' | 'published' | 'archived';

export interface ProjectRecord {
  id: string;
  slug: string;
  title: string;
  summary: string;
  specialtyId: string;
  appId: OSAppId;
  kind?: ProjectKind;
  category?: string;
  experimentStatus?: ExperimentStatus;
  technicalNotes?: string;
  status: PublicationStatus;
  featured: boolean;
  coverAssetId?: string;
  galleryAssetIds?: string[];
  technologies: string[];
  repositoryUrl?: string;
  liveUrl?: string;
  demoUrl?: string;
  publishedAt?: string;
  updatedAt: string;
}

export interface ProjectDocSection {
  id: string;
  heading: string;
  bodyMarkdown: string;
  order: number;
}

export interface ProjectCodeHighlight {
  id: string;
  title: string;
  language: string;
  snippet: string;
  caption?: string;
}

export interface ProjectHardwareComponent {
  id: string;
  name: string;
  specification: string;
  role?: string;
}

export interface ProjectDiagram {
  id: string;
  title: string;
  url: string;
  caption?: string;
}

export interface ProjectReference {
  id: string;
  label: string;
  url: string;
}

export interface ProjectDocumentationRecord {
  id: string;
  projectId: string;
  overview: string;
  problem?: string;
  objectives?: string[];
  technologies?: string[];
  architecture?: string;
  architectureNotes: string;
  implementation?: string;
  challenges?: string;
  results?: string;
  lessons?: string;
  diagrams?: ProjectDiagram[];
  references?: ProjectReference[];
  codeHighlights?: ProjectCodeHighlight[];
  hardwareComponents?: ProjectHardwareComponent[];
  sections: ProjectDocSection[];
  mediaAssetIds: string[];
  galleryAssetIds?: string[];
  repositoryUrl?: string;
  demoUrl?: string;
  updatedAt: string;
}

export interface ExperienceRecord {
  id: string;
  role: string;
  organization: string;
  periodLabel: string;
  startDate?: string;
  endDate?: string;
  isCurrent?: boolean;
  summary: string;
  highlights: string[];
  order: number;
  published: boolean;
  updatedAt: string;
}

export type CommunityActivityType =
  | 'education'
  | 'event'
  | 'collaboration'
  | 'mentorship'
  | 'talk'
  | 'open-source'
  | 'writing';

export interface CommunityActivityRecord {
  id: string;
  activityType: CommunityActivityType;
  title: string;
  organizationOrVenue?: string;
  roleLabel?: string;
  dateLabel: string;
  summary: string;
  impactNotes?: string;
  participantsOrReach?: string;
  mediaAssetIds?: string[];
  videoUrl?: string;
  externalUrl?: string;
  featured?: boolean;
  order?: number;
  status?: PublicationStatus;
  published: boolean;
  updatedAt: string;
}

export interface ContactChannel {
  id: string;
  label: string;
  value: string;
  href?: string;
}

export interface ContactPreferences {
  acceptInquiries?: boolean;
  preferredChannel?: string;
  responseWindowNote?: string;
}

export interface ContactInformationRecord {
  id: string;
  primaryEmail: string;
  inquiryTopics: string[];
  availabilityNote: string;
  channels: ContactChannel[];
  preferences?: ContactPreferences;
  updatedAt: string;
}

export interface DesktopAppConfigRecord {
  appId: OSAppId;
  title: string;
  shortLabel: string;
  subtitle: string;
  iconKey?: string;
  category: OSAppCategory;
  order: number;
  enabled: boolean;
  showOnDesktop: boolean;
  pinnedToTaskbar: boolean;
  pinnedToStart: boolean;
  defaultSize: {
    width: number;
    height: number;
  };
  defaultPositionOffset: {
    x: number;
    y: number;
  };
  cmsCollectionKey: CMSCollectionName;
  updatedAt?: string;
}

export interface AssistantFaqRecord {
  id: string;
  question: string;
  answer: string;
  /** Optional button under the answer that opens one of the desktop apps. */
  actionAppId?: OSAppId;
  actionLabel?: string;
}

export interface AssistantConfigRecord {
  id: string;
  enabled: boolean;
  name: string;
  greeting: string;
  faqs: AssistantFaqRecord[];
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId?: string | null;
  action: string;
  collection: string;
  recordId: string;
  summary: string;
  createdAt: string;
}

export type ContactEnquiryStatus = 'new' | 'read' | 'in_progress' | 'replied' | 'archived';

export interface ContactEnquiryRecord {
  id: string;
  senderName: string;
  senderEmail: string;
  topic: string;
  message: string;
  status: ContactEnquiryStatus;
  spamScore: number;
  emailDispatchStatus: 'not_configured' | 'sent' | 'failed';
  emailProviderId?: string;
  adminNotes?: string;
  readAt?: string;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedProjectsResult {
  items: ProjectRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type ClientReviewStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'archived';

export type ClientReviewSource = 'owner' | 'public';

export interface ClientReviewRecord {
  id: string;
  clientName: string;
  organisation?: string;
  serviceOrProject?: string;
  reviewText: string;
  /** Optional 1–5 star rating; omitted when the client did not give a numeric rating. */
  rating?: number | null;
  status: ClientReviewStatus;
  featured: boolean;
  order: number;
  source?: ClientReviewSource;
  consentGiven?: boolean;
  consentLanguage?: 'en' | 'sw';
  consentVersion?: string;
  consentAt?: string;
  spamScore?: number;
  rejectedAt?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CMSConnectionSource = 'supabase-live' | 'unconnected-baseline' | 'supabase-error';

export interface PortfolioContentSnapshot {
  profile: ProfileRecord;
  specialties: SpecialtyRecord[];
  projects: ProjectRecord[];
  projectDocumentation: ProjectDocumentationRecord[];
  mediaAssets: Record<string, MediaAssetRecord>;
  experience: ExperienceRecord[];
  achievements: AchievementRecord[];
  communityActivities: CommunityActivityRecord[];
  contactInformation: ContactInformationRecord;
  desktopApps: DesktopAppConfigRecord[];
  /** Optional so older snapshots and fixtures keep working. */
  assistant?: AssistantConfigRecord;
  /** Optional so older snapshots and fixtures keep working. */
  reviews?: ClientReviewRecord[];
}
