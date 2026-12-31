import { OSAppId } from '../os/types';
import { DEFAULT_ASSISTANT_CONFIG } from './assistantDefaults';
import { ContentRepository, ProjectQueryFilter } from './repository';
import { filterApprovedReviews, selectFeaturedReview, sortApprovedReviews } from './reviews';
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
  ProjectRecord,
  SpecialtyRecord,
} from './schema';

/**
 * Defense-in-depth read-only repository over a PortfolioContentSnapshot.
 * Enforces published-only and public-media boundaries in memory on top of
 * PostgreSQL Row-Level Security so draft or archived records never leak publicly.
 */
export class SnapshotContentRepository implements ContentRepository {
  protected snapshot: PortfolioContentSnapshot;

  constructor(snapshot: PortfolioContentSnapshot) {
    this.snapshot = SnapshotContentRepository.sanitizePublicSnapshot(snapshot);
  }

  static sanitizePublicSnapshot(raw: PortfolioContentSnapshot): PortfolioContentSnapshot {
    const publishedProjects = raw.projects.filter((p) => p.status === 'published');
    const publishedProjectIds = new Set(publishedProjects.map((p) => p.id));

    const publicMedia: Record<string, MediaAssetRecord> = {};
    for (const [id, asset] of Object.entries(raw.mediaAssets)) {
      if (asset.visibility !== 'private') {
        publicMedia[id] = asset;
      }
    }

    return {
      ...raw,
      specialties: raw.specialties.filter((s) => s.published),
      projects: publishedProjects,
      projectDocumentation: raw.projectDocumentation.filter((d) =>
        publishedProjectIds.has(d.projectId)
      ),
      mediaAssets: publicMedia,
      experience: raw.experience.filter((e) => e.published),
      achievements: raw.achievements.filter((a) => a.published),
      communityActivities: raw.communityActivities.filter(
        (c) => c.published && (c.status ?? 'published') === 'published'
      ),
      desktopApps: raw.desktopApps.filter((a) => a.enabled),
      reviews: filterApprovedReviews(raw.reviews),
    };
  }

  getSnapshot(): PortfolioContentSnapshot {
    return this.snapshot;
  }

  getProfile(): ProfileRecord {
    return this.snapshot.profile;
  }

  /**
   * Desktop apps visitors can open. Lab, Experiments and Community apps are hidden until they have
   * published content, so nobody lands on an empty "coming soon" window. Profile, Projects, Contact
   * and Settings are always available.
   */
  getDesktopApps(): DesktopAppConfigRecord[] {
    return [...this.snapshot.desktopApps]
      .filter((app) => app.enabled && this.appHasContent(app.appId))
      .sort((a, b) => a.order - b.order);
  }

  getAllDesktopApps(): DesktopAppConfigRecord[] {
    return [...this.snapshot.desktopApps]
      .filter((app) => app.enabled)
      .sort((a, b) => a.order - b.order);
  }

  private appHasContent(appId: OSAppId): boolean {
    switch (appId) {
      case 'software-lab':
      case 'cloud-studio':
      case 'ai-lab':
      case 'robotics-lab':
      case 'security-centre':
        return this.snapshot.projects.some((p) => p.status === 'published' && p.appId === appId);
      case 'experiments':
        return this.getExperiments().length > 0;
      case 'community':
        return this.getCommunityActivities().length > 0;
      default:
        return true;
    }
  }

  getSpecialties(): SpecialtyRecord[] {
    return [...this.snapshot.specialties]
      .filter((spec) => spec.published)
      .sort((a, b) => a.order - b.order);
  }

  getSpecialtyByAppId(appId: OSAppId): SpecialtyRecord | undefined {
    return this.snapshot.specialties.find((spec) => spec.appId === appId && spec.published);
  }

  getProjects(filter?: ProjectQueryFilter): ProjectRecord[] {
    const query = filter?.query?.trim().toLowerCase();
    return this.snapshot.projects.filter((project) => {
      if (project.status !== 'published') return false;
      if (filter?.featuredOnly && !project.featured) return false;
      if (filter?.appId && project.appId !== filter.appId) return false;
      if (filter?.specialtyId && project.specialtyId !== filter.specialtyId) return false;
      if (filter?.kind && project.kind !== filter.kind) return false;
      if (filter?.category && project.category !== filter.category) return false;
      if (filter?.technology && !project.technologies.includes(filter.technology)) return false;
      if (query) {
        const haystack = [
          project.title,
          project.summary,
          project.category ?? '',
          project.technicalNotes ?? '',
          ...project.technologies,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  getProjectsPaginated(filter?: ProjectQueryFilter): PaginatedProjectsResult {
    const allMatches = this.getProjects(filter);
    const pageSize = Math.max(1, Math.min(50, filter?.pageSize ?? 9));
    const total = allMatches.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.max(1, Math.min(totalPages, filter?.page ?? 1));
    const start = (page - 1) * pageSize;
    return {
      items: allMatches.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  getProjectById(id: string): ProjectRecord | undefined {
    return this.snapshot.projects.find(
      (project) => project.id === id && project.status === 'published'
    );
  }

  getProjectBySlug(slug: string): ProjectRecord | undefined {
    return this.snapshot.projects.find(
      (project) => project.slug === slug && project.status === 'published'
    );
  }

  getExperiments(filter?: { specialtyId?: string; query?: string }): ProjectRecord[] {
    const query = filter?.query?.trim().toLowerCase();
    return this.snapshot.projects.filter((project) => {
      if (project.status !== 'published') return false;
      const isExperiment = project.appId === 'experiments' || project.kind === 'experiment';
      if (!isExperiment) return false;
      if (filter?.specialtyId && project.specialtyId !== filter.specialtyId) return false;
      if (query) {
        const haystack = [
          project.title,
          project.summary,
          project.technicalNotes ?? '',
          ...project.technologies,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  getProjectDocumentation(projectId: string): ProjectDocumentationRecord | undefined {
    const parent = this.snapshot.projects.find(
      (p) => p.id === projectId && p.status === 'published'
    );
    if (!parent) return undefined;
    return this.snapshot.projectDocumentation.find((doc) => doc.projectId === projectId);
  }

  getMediaAsset(assetId: string): MediaAssetRecord | undefined {
    const asset = this.snapshot.mediaAssets[assetId];
    if (!asset || asset.visibility === 'private') return undefined;
    return asset;
  }

  getExperience(): ExperienceRecord[] {
    return [...this.snapshot.experience]
      .filter((exp) => exp.published)
      .sort((a, b) => a.order - b.order);
  }

  getAchievements(): AchievementRecord[] {
    return [...this.snapshot.achievements]
      .filter((item) => item.published)
      .sort(
        (a, b) =>
          Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || a.order - b.order
      );
  }

  getCommunityActivities(): CommunityActivityRecord[] {
    return [...this.snapshot.communityActivities]
      .filter((item) => item.published && (item.status ?? 'published') === 'published')
      .sort(
        (a, b) =>
          Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
          (a.order ?? 0) - (b.order ?? 0)
      );
  }

  getContactInformation(): ContactInformationRecord {
    return this.snapshot.contactInformation;
  }

  getAssistantConfig(): AssistantConfigRecord {
    return this.snapshot.assistant ?? DEFAULT_ASSISTANT_CONFIG;
  }

  getReviews(): ClientReviewRecord[] {
    return sortApprovedReviews(this.snapshot.reviews ?? []);
  }

  getFeaturedReview(): ClientReviewRecord | undefined {
    return selectFeaturedReview(this.snapshot.reviews);
  }
}
