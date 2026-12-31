import { ContentRepository } from '../cms/repository';
import {
  AchievementRecord,
  CommunityActivityRecord,
  CommunityActivityType,
} from '../cms/schema';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../cms/urlSanitizers';

export type StoryKind = 'event' | 'achievement';

export interface StoryItem {
  id: string;
  kind: StoryKind;
  categoryLabel: string;
  title: string;
  subtitle?: string;
  dateLabel?: string;
  venueOrIssuer?: string;
  roleLabel?: string;
  reachLabel?: string;
  description: string;
  editorialNotes?: string;
  posterUrl?: string;
  posterAlt?: string;
  /** Safe MP4 video URL sourced strictly from existing CMS fields (never fabricated). */
  videoUrl?: string;
  externalUrl?: string;
  /** Original source record ID for focusing the corresponding app/item on Stop Story. */
  sourceId: string;
}

const ACTIVITY_CATEGORY_LABELS: Record<CommunityActivityType, string> = {
  education: 'Education',
  event: 'Event',
  collaboration: 'Collaboration',
  mentorship: 'Mentorship',
  talk: 'Talk & Lecture',
  'open-source': 'Open Source',
  writing: 'Technical Writing',
};

function isSafeMp4VideoUrl(rawUrl?: string | null): string | undefined {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return undefined;
  try {
    const parsed = new URL(safe);
    if (parsed.protocol !== 'https:') return undefined;
    if (!parsed.pathname.toLowerCase().endsWith('.mp4')) return undefined;
    return safe;
  } catch {
    return undefined;
  }
}

function resolveStoryMedia(
  mediaAssetIds: string[] | undefined,
  fallbackTitle: string,
  explicitVideoUrl: string | undefined,
  fallbackExternalUrl: string | undefined,
  repository: ContentRepository
): { posterUrl?: string; posterAlt?: string; videoUrl?: string } {
  let posterUrl: string | undefined;
  let posterAlt: string | undefined;
  let videoUrl = isSafeMp4VideoUrl(explicitVideoUrl);

  for (const assetId of mediaAssetIds ?? []) {
    const asset = repository.getMediaAsset(assetId);
    if (!asset || asset.visibility === 'private') continue;

    if (!videoUrl && asset.mimeType.toLowerCase() === 'video/mp4') {
      videoUrl = isSafeMp4VideoUrl(asset.url);
      continue;
    }

    if (!posterUrl && asset.mimeType.toLowerCase().startsWith('image/')) {
      const safeImg = sanitizeMediaSrc(asset.url);
      if (safeImg) {
        posterUrl = safeImg;
        posterAlt = asset.alt?.trim() || fallbackTitle;
      }
    }
  }

  // Fallback check: if an existing record places a direct https .mp4 URL in externalUrl/verificationUrl.
  if (!videoUrl) {
    videoUrl = isSafeMp4VideoUrl(fallbackExternalUrl);
  }

  return { posterUrl, posterAlt, videoUrl };
}

function buildEventStoryItem(
  activity: CommunityActivityRecord,
  repository: ContentRepository
): StoryItem {
  const { posterUrl, posterAlt, videoUrl } = resolveStoryMedia(
    activity.mediaAssetIds,
    activity.title,
    activity.videoUrl,
    activity.externalUrl,
    repository
  );
  const safeExternal = sanitizeHttpUrl(activity.externalUrl);
  const nonVideoExternal = safeExternal && safeExternal !== videoUrl ? safeExternal : undefined;

  return {
    id: `event:${activity.id}`,
    kind: 'event',
    categoryLabel: ACTIVITY_CATEGORY_LABELS[activity.activityType] ?? 'Event',
    title: activity.title,
    subtitle: activity.roleLabel || undefined,
    dateLabel: activity.dateLabel || undefined,
    venueOrIssuer: activity.organizationOrVenue || undefined,
    roleLabel: activity.roleLabel || undefined,
    reachLabel: activity.participantsOrReach || undefined,
    description: activity.summary,
    editorialNotes: activity.impactNotes || undefined,
    posterUrl,
    posterAlt,
    videoUrl,
    externalUrl: nonVideoExternal,
    sourceId: activity.id,
  };
}

function buildAchievementStoryItem(
  achievement: AchievementRecord,
  repository: ContentRepository
): StoryItem {
  const { posterUrl, posterAlt, videoUrl } = resolveStoryMedia(
    achievement.mediaAssetIds,
    achievement.title,
    achievement.videoUrl,
    achievement.verificationUrl,
    repository
  );
  const safeExternal = sanitizeHttpUrl(achievement.verificationUrl);
  const nonVideoExternal = safeExternal && safeExternal !== videoUrl ? safeExternal : undefined;

  return {
    id: `achievement:${achievement.id}`,
    kind: 'achievement',
    categoryLabel: 'Achievement',
    title: achievement.title,
    dateLabel: achievement.dateLabel || undefined,
    venueOrIssuer: achievement.issuerOrContext || undefined,
    description: achievement.summary,
    posterUrl,
    posterAlt,
    videoUrl,
    externalUrl: nonVideoExternal,
    sourceId: achievement.id,
  };
}

/**
 * Builds ordered Story Mode items purely from existing published CMS collections
 * (`communityActivities` and `achievements`). No duplicate repository or mock data.
 */
export function getStoryItemsFromRepository(repository: ContentRepository): {
  events: StoryItem[];
  achievements: StoryItem[];
  all: StoryItem[];
} {
  const events = repository
    .getCommunityActivities()
    .map((activity) => buildEventStoryItem(activity, repository));
  const achievements = repository
    .getAchievements()
    .map((achievement) => buildAchievementStoryItem(achievement, repository));

  return {
    events,
    achievements,
    all: [...events, ...achievements],
  };
}
