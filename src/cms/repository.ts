import { OSAppId } from '../os/types';
import {
  AchievementRecord,
  AssistantConfigRecord,
  ClientReviewRecord,
  CommunityActivityRecord,
  ContactInformationRecord,
  DesktopAppConfigRecord,
  ExperienceRecord,
  MediaAssetRecord,
  PaginatedProjectsResult,
  PortfolioContentSnapshot,
  ProfileRecord,
  ProjectDocumentationRecord,
  ProjectKind,
  ProjectRecord,
  SpecialtyRecord,
} from './schema';

export interface ProjectQueryFilter {
  appId?: OSAppId;
  specialtyId?: string;
  kind?: ProjectKind;
  category?: string;
  technology?: string;
  query?: string;
  featuredOnly?: boolean;
  page?: number;
  pageSize?: number;
}

/**
 * Public read-only contract consumed by the desktop environment and apps.
 * Private authenticated CMS implementations supply an adapter
 * satisfying this interface without altering UI components.
 */
export interface ContentRepository {
  getSnapshot(): PortfolioContentSnapshot;
  getProfile(): ProfileRecord;
  /** Apps visitors can currently open (labs without published work are hidden). */
  getDesktopApps(): DesktopAppConfigRecord[];
  /** Every enabled app, including ones hidden for lack of content. Used for lookups and layout defaults. */
  getAllDesktopApps(): DesktopAppConfigRecord[];
  getSpecialties(): SpecialtyRecord[];
  getSpecialtyByAppId(appId: OSAppId): SpecialtyRecord | undefined;
  getProjects(filter?: ProjectQueryFilter): ProjectRecord[];
  getProjectsPaginated(filter?: ProjectQueryFilter): PaginatedProjectsResult;
  getProjectById(id: string): ProjectRecord | undefined;
  getProjectBySlug(slug: string): ProjectRecord | undefined;
  getExperiments(filter?: { specialtyId?: string; query?: string }): ProjectRecord[];
  getProjectDocumentation(projectId: string): ProjectDocumentationRecord | undefined;
  getMediaAsset(assetId: string): MediaAssetRecord | undefined;
  getExperience(): ExperienceRecord[];
  getAchievements(): AchievementRecord[];
  getCommunityActivities(): CommunityActivityRecord[];
  getContactInformation(): ContactInformationRecord;
  getAssistantConfig(): AssistantConfigRecord;
  getReviews(): ClientReviewRecord[];
  getFeaturedReview(): ClientReviewRecord | undefined;
}
