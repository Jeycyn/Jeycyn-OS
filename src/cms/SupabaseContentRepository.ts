import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client';
import { retrySafeRead, structuredLog, withTimeout } from '../lib/reliability';
import {
  mapAchievementRow,
  mapCommunityRow,
  mapContactRow,
  mapAssistantRow,
  mapDesktopAppRow,
  mapDocumentationRow,
  mapExperienceRow,
  mapMediaRow,
  mapProfileRow,
  mapProjectRow,
  mapReviewRow,
  mapSpecialtyRow,
} from '../lib/supabase/mappers';
import { DEFAULT_ASSISTANT_CONFIG } from './assistantDefaults';
import { defaultContentRepository } from './defaultStore';
import { SnapshotContentRepository } from './SnapshotContentRepository';
import { ClientReviewRecord, MediaAssetRecord, PortfolioContentSnapshot } from './schema';

const DEFAULT_CACHE_TTL_MS = 60_000;
export const CMS_SYNC_CHANNEL_NAME = 'jeycyn-cms-sync';
export const CMS_SYNC_STORAGE_KEY = 'jeycyn_cms_sync_ts';

export interface SupabaseFetchResult {
  repository: SnapshotContentRepository;
  fetchedAt: string;
  fromCache: boolean;
}

let cachedEntry: {
  snapshot: PortfolioContentSnapshot;
  timestampMs: number;
  fetchedAt: string;
} | null = null;

export function getPublicCacheTimestamp(): number | null {
  return cachedEntry?.timestampMs ?? null;
}

/**
 * Invalidates in-memory public snapshot cache and notifies any open tabs
 * so published/unpublished/deleted changes propagate without redeployment.
 */
export function clearPublicContentCache(broadcast = true): void {
  cachedEntry = null;
  if (!broadcast || typeof window === 'undefined') return;

  const stamp = String(Date.now());
  try {
    window.localStorage.setItem(CMS_SYNC_STORAGE_KEY, stamp);
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CMS_SYNC_CHANNEL_NAME);
      ch.postMessage({ type: 'cms-cache-invalidated', ts: stamp });
      ch.close();
    }
  } catch {
    // BroadcastChannel optional
  }
}

export async function checkSupabasePublicHealth(): Promise<{
  configured: boolean;
  reachable: boolean;
  latencyMs?: number;
  error?: string;
}> {
  if (!isSupabaseConfigured) {
    return { configured: false, reachable: false, error: 'Environment variables unset' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { configured: false, reachable: false, error: 'Supabase client unavailable' };
  }

  const start = Date.now();
  try {
    const res = await withTimeout(
      Promise.resolve(client.rpc('cms_health_check')),
      6000,
      'cms_health_check'
    );
    if (res.error) {
      // Fallback probe against public profile if 0003 RPC is not yet migrated
      const fallback = await withTimeout(
        Promise.resolve(client.from('cms_profile').select('id').limit(1)),
        6000,
        'cms_profile_probe'
      );
      if (fallback.error) {
        return { configured: true, reachable: false, error: fallback.error.message };
      }
    }
    return { configured: true, reachable: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      configured: true,
      reachable: false,
      error: err instanceof Error ? err.message : 'Health probe failed',
    };
  }
}

/**
 * Fetches published portfolio content from Supabase using ONLY the public anon client.
 * PostgreSQL RLS strictly isolates unpublished drafts and private media.
 * Uses bounded timeouts + safe read retries and throws sanitized errors on failure.
 */
export async function fetchPublicSupabaseRepository(options?: {
  forceRefresh?: boolean;
  cacheTtlMs?: number;
}): Promise<SupabaseFetchResult> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase client is not configured in environment variables.');
  }

  const ttl = options?.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const now = Date.now();

  if (!options?.forceRefresh && cachedEntry && now - cachedEntry.timestampMs < ttl) {
    return {
      repository: new SnapshotContentRepository(cachedEntry.snapshot),
      fetchedAt: cachedEntry.fetchedAt,
      fromCache: true,
    };
  }

  const queryResults = await retrySafeRead(
    async () => {
      const results = await Promise.all([
        client.from('cms_profile').select('*').limit(1).maybeSingle(),
        client
          .from('cms_specialties')
          .select('*')
          .eq('published', true)
          .order('sort_order', { ascending: true }),
        client
          .from('cms_projects')
          .select('*')
          .eq('status', 'published')
          .order('published_at', { ascending: false, nullsFirst: false }),
        client.from('cms_project_documentation').select('*'),
        client.from('cms_media_assets').select('*').eq('visibility', 'public'),
        client
          .from('cms_experience')
          .select('*')
          .eq('published', true)
          .order('sort_order', { ascending: true }),
        client
          .from('cms_achievements')
          .select('*')
          .eq('published', true)
          .order('sort_order', { ascending: true }),
        client
          .from('cms_community_activities')
          .select('*')
          .eq('status', 'published')
          .eq('published', true),
        client.from('cms_contact_information').select('*').limit(1).maybeSingle(),
        client
          .from('cms_desktop_app_config')
          .select('*')
          .eq('enabled', true)
          .order('sort_order', { ascending: true }),
      ]);

      const firstError = results.find((r) => Boolean(r.error))?.error;
      if (firstError) {
        throw new Error(
          `Unable to synchronize portfolio records from Supabase (${firstError.message}).`
        );
      }
      return results;
    },
    { operationName: 'fetchPublicSupabaseRepository', maxAttempts: 2, timeoutMs: 12_000 }
  );

  const [
    profileRes,
    specialtiesRes,
    projectsRes,
    docsRes,
    mediaRes,
    experienceRes,
    achievementsRes,
    communityRes,
    contactRes,
    desktopAppsRes,
  ] = queryResults;

  // The assistant table arrives with migration 0004. Fetch it independently so a database that has
  // not run that migration yet still loads the whole portfolio (the bot then uses defaults).
  let assistant = DEFAULT_ASSISTANT_CONFIG;
  try {
    const assistantRes = await withTimeout(
      Promise.resolve(client.from('cms_assistant').select('*').limit(1).maybeSingle()),
      6000,
      'fetch_assistant'
    );
    if (!assistantRes.error && assistantRes.data) {
      assistant = mapAssistantRow(assistantRes.data as Record<string, unknown>);
    }
  } catch {
    /* keep defaults */
  }

  // Client reviews table arrives with migration 0010. Fetch independently so databases
  // that have not applied 0010 yet still load the rest of the portfolio cleanly.
  let reviews: ClientReviewRecord[] = [];
  try {
    const reviewsRes = await withTimeout(
      Promise.resolve(
        client
          .from('cms_reviews')
          .select(
            'id, client_name, organisation, service_or_project, review_text, rating, status, featured, sort_order, approved_at, created_at, updated_at'
          )
          .eq('status', 'approved')
          .order('featured', { ascending: false })
          .order('sort_order', { ascending: true })
          .order('approved_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
      ),
      6000,
      'fetch_reviews'
    );
    if (!reviewsRes.error && Array.isArray(reviewsRes.data)) {
      reviews = reviewsRes.data.map((r) => mapReviewRow(r as Record<string, unknown>));
    }
  } catch {
    /* keep empty array */
  }

  const baseline = defaultContentRepository.getSnapshot();

  const mediaAssets: Record<string, MediaAssetRecord> = {
    ...baseline.mediaAssets,
  };
  for (const row of mediaRes.data ?? []) {
    const mapped = mapMediaRow(row as Record<string, unknown>);
    if (mapped.visibility !== 'private') {
      mediaAssets[mapped.id] = mapped;
    }
  }

  const profile = profileRes.data
    ? mapProfileRow(profileRes.data as Record<string, unknown>)
    : baseline.profile;

  if (!profile.avatarAssetId || !mediaAssets[profile.avatarAssetId]) {
    profile.avatarAssetId = baseline.profile.avatarAssetId;
  }

  const specialties =
    specialtiesRes.data && specialtiesRes.data.length > 0
      ? specialtiesRes.data.map((r) => mapSpecialtyRow(r as Record<string, unknown>))
      : baseline.specialties;

  const projects = (projectsRes.data ?? []).map((r) =>
    mapProjectRow(r as Record<string, unknown>)
  );

  const projectDocumentation = (docsRes.data ?? []).map((r) =>
    mapDocumentationRow(r as Record<string, unknown>)
  );

  const experience = (experienceRes.data ?? []).map((r) =>
    mapExperienceRow(r as Record<string, unknown>)
  );

  const achievements = (achievementsRes.data ?? []).map((r) =>
    mapAchievementRow(r as Record<string, unknown>)
  );

  const communityActivities = (communityRes.data ?? []).map((r) =>
    mapCommunityRow(r as Record<string, unknown>)
  );

  const contactInformation = contactRes.data
    ? mapContactRow(contactRes.data as Record<string, unknown>)
    : baseline.contactInformation;

  const desktopApps =
    desktopAppsRes.data && desktopAppsRes.data.length > 0
      ? desktopAppsRes.data.map((r) => mapDesktopAppRow(r as Record<string, unknown>))
      : baseline.desktopApps;

  const snapshot: PortfolioContentSnapshot = {
    profile,
    specialties,
    projects,
    projectDocumentation,
    mediaAssets,
    experience,
    achievements,
    communityActivities,
    contactInformation,
    desktopApps,
    assistant,
    reviews,
  };

  const fetchedAt = new Date().toISOString();
  cachedEntry = {
    snapshot,
    timestampMs: Date.now(),
    fetchedAt,
  };

  structuredLog('info', 'public-cms', 'synced_published_snapshot', {
    projects: projects.length,
    community: communityActivities.length,
    media: Object.keys(mediaAssets).length,
  });

  return {
    repository: new SnapshotContentRepository(snapshot),
    fetchedAt,
    fromCache: false,
  };
}
