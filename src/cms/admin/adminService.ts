import { retrySafeRead, structuredLog, withTimeout } from '../../lib/reliability';
import { getSupabaseClient } from '../../lib/supabase/client';
import {
  mapAchievementRow,
  mapAuditLogRow,
  mapCommunityRow,
  mapAssistantRow,
  mapContactEnquiryRow,
  mapContactRow,
  mapDesktopAppRow,
  mapDocumentationRow,
  mapExperienceRow,
  mapMediaRow,
  mapProfileRow,
  mapProjectRow,
  mapReviewRow,
  mapSpecialtyRow,
} from '../../lib/supabase/mappers';
import { defaultContentRepository } from '../defaultStore';
import {
  findAssetReferences,
  generateSafeStoragePath,
  validateMediaBuffer,
} from '../mediaSecurity';
import {
  executeAuditInsert,
  executeMediaDeletion,
  type MediaDeleteResult,
} from './adminReliability';
export type { MediaDeleteResult };
import {
  AchievementRecord,
  AssistantConfigRecord,
  AuditLogRecord,
  ClientReviewRecord,
  ClientReviewStatus,
  CommunityActivityRecord,
  ContactEnquiryRecord,
  ContactEnquiryStatus,
  ContactInformationRecord,
  DesktopAppConfigRecord,
  ExperienceRecord,
  MediaAssetRecord,
  PortfolioContentSnapshot,
  ProfileRecord,
  ProjectDocumentationRecord,
  ProjectRecord,
  PublicationStatus,
  SpecialtyRecord,
} from '../schema';
import { clearPublicContentCache } from '../SupabaseContentRepository';
import {
  achievementSchema,
  communityActivitySchema,
  contactEnquiryUpdateSchema,
  assistantConfigSchema,
  clientReviewSchema,
  type ClientReviewInput,
  contactInformationSchema,
  desktopAppConfigSchema,
  experienceSchema,
  mediaMetadataSchema,
  profileSchema,
  projectDocumentationSchema,
  projectSchema,
  specialtySchema,
} from '../validation';
import { resolveAvatarAssetIdForSave } from '../avatarUtils';
import { DEFAULT_ASSISTANT_CONFIG } from '../assistantDefaults';

export interface AdminWorkspaceData {
  snapshot: PortfolioContentSnapshot;
  auditLogs: AuditLogRecord[];
  enquiries: ContactEnquiryRecord[];
  enquiriesSchemaReady: boolean;
  assistant: AssistantConfigRecord;
  assistantSchemaReady: boolean;
  reviews: ClientReviewRecord[];
  reviewsSchemaReady: boolean;
  stats: {
    publishedProjects: number;
    draftProjects: number;
    archivedProjects: number;
    experimentsCount: number;
    publishedCommunity: number;
    draftCommunity: number;
    mediaAssetsCount: number;
    experienceCount: number;
    achievementsCount: number;
    newEnquiriesCount: number;
    totalEnquiriesCount: number;
    approvedReviewsCount: number;
    pendingReviewsCount: number;
    draftReviewsCount: number;
    rejectedReviewsCount: number;
    archivedReviewsCount: number;
  };
}

export interface CmsBackupExportPayload {
  schemaVersion: number;
  exportedAt: string;
  source: 'jeycyn-os-private-cms';
  exportedBy: string;
  collections: PortfolioContentSnapshot & {
    enquiries: ContactEnquiryRecord[];
  };
}

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase client is not configured.');
  }
  return client;
}

async function logAudit(
  action: string,
  collection: string,
  recordId: string,
  summary: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { data } = await client.auth.getUser().catch(() => ({ data: { user: null } }));
  await executeAuditInsert({
    collection,
    action,
    insertFn: () =>
      client.from('cms_audit_log').insert({
        actor_id: data.user?.id ?? null,
        action,
        collection,
        record_id: recordId,
        summary,
      }),
    onLog: structuredLog,
  });
}

async function readImageDimensions(
  file: File
): Promise<{ width?: number; height?: number }> {
  if (!file.type.startsWith('image/') || typeof window === 'undefined') {
    return {};
  }
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const dims = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return dims;
    } catch {
      return {};
    }
  }
  return {};
}

export async function fetchAdminWorkspaceData(): Promise<AdminWorkspaceData> {
  const client = requireClient();

  const results = await retrySafeRead(
    async () => {
      const responses = await Promise.all([
        client.from('cms_profile').select('*').limit(1).maybeSingle(),
        client.from('cms_specialties').select('*').order('sort_order', { ascending: true }),
        client.from('cms_projects').select('*').order('updated_at', { ascending: false }),
        client.from('cms_project_documentation').select('*'),
        client.from('cms_media_assets').select('*').order('updated_at', { ascending: false }),
        client.from('cms_experience').select('*').order('sort_order', { ascending: true }),
        client.from('cms_achievements').select('*').order('sort_order', { ascending: true }),
        client
          .from('cms_community_activities')
          .select('*')
          .order('updated_at', { ascending: false }),
        client.from('cms_contact_information').select('*').limit(1).maybeSingle(),
        client.from('cms_desktop_app_config').select('*').order('sort_order', { ascending: true }),
        client.from('cms_audit_log').select('*').order('created_at', { ascending: false }).limit(25),
      ]);

      const firstError = responses.find((r) => Boolean(r.error))?.error;
      if (firstError) {
        throw new Error(`Admin workspace fetch failed: ${firstError.message}`);
      }
      return responses;
    },
    { operationName: 'fetchAdminWorkspaceData', maxAttempts: 2, timeoutMs: 14_000 }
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
    auditRes,
  ] = results;

  // Query Milestone 5 enquiries table independently so pre-0003 databases remain functional
  let enquiries: ContactEnquiryRecord[] = [];
  let enquiriesSchemaReady = true;
  try {
    const enquiryRes = await withTimeout(
      Promise.resolve(
        client
          .from('cms_contact_enquiries')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      8000,
      'fetch_contact_enquiries'
    );
    if (enquiryRes.error) {
      enquiriesSchemaReady = false;
      structuredLog('warn', 'admin-cms', 'enquiries_table_unavailable', {
        error: enquiryRes.error.message,
      });
    } else {
      enquiries = (enquiryRes.data ?? []).map((r) =>
        mapContactEnquiryRow(r as Record<string, unknown>)
      );
    }
  } catch {
    enquiriesSchemaReady = false;
  }

  // Assistant table arrives with migration 0004; keep older databases working.
  let assistant: AssistantConfigRecord = DEFAULT_ASSISTANT_CONFIG;
  let assistantSchemaReady = true;
  try {
    const assistantRes = await withTimeout(
      Promise.resolve(client.from('cms_assistant').select('*').limit(1).maybeSingle()),
      8000,
      'fetch_assistant'
    );
    if (assistantRes.error) {
      assistantSchemaReady = false;
      structuredLog('warn', 'admin-cms', 'assistant_table_unavailable', {
        error: assistantRes.error.message,
      });
    } else if (assistantRes.data) {
      assistant = mapAssistantRow(assistantRes.data as Record<string, unknown>);
    }
  } catch {
    assistantSchemaReady = false;
  }

  // Client reviews table arrives with migration 0010; keep older databases working.
  let reviews: ClientReviewRecord[] = [];
  let reviewsSchemaReady = true;
  try {
    const reviewsRes = await withTimeout(
      Promise.resolve(
        client
          .from('cms_reviews')
          .select('*')
          .order('featured', { ascending: false })
          .order('sort_order', { ascending: true })
          .order('updated_at', { ascending: false })
      ),
      8000,
      'fetch_reviews'
    );
    if (reviewsRes.error) {
      reviewsSchemaReady = false;
      structuredLog('warn', 'admin-cms', 'reviews_table_unavailable', {
        error: reviewsRes.error.message,
      });
    } else {
      reviews = (reviewsRes.data ?? []).map((r) =>
        mapReviewRow(r as Record<string, unknown>)
      );
    }
  } catch {
    reviewsSchemaReady = false;
  }

  const baseline = defaultContentRepository.getSnapshot();
  const mediaAssets: Record<string, MediaAssetRecord> = {};
  for (const row of mediaRes.data ?? []) {
    const mapped = mapMediaRow(row as Record<string, unknown>);
    mediaAssets[mapped.id] = mapped;
  }

  const projects = (projectsRes.data ?? []).map((r) =>
    mapProjectRow(r as Record<string, unknown>)
  );
  const communityActivities = (communityRes.data ?? []).map((r) =>
    mapCommunityRow(r as Record<string, unknown>)
  );
  const experience = (experienceRes.data ?? []).map((r) =>
    mapExperienceRow(r as Record<string, unknown>)
  );
  const achievements = (achievementsRes.data ?? []).map((r) =>
    mapAchievementRow(r as Record<string, unknown>)
  );

  const snapshot: PortfolioContentSnapshot = {
    profile: profileRes.data
      ? mapProfileRow(profileRes.data as Record<string, unknown>)
      : baseline.profile,
    specialties:
      specialtiesRes.data && specialtiesRes.data.length > 0
        ? specialtiesRes.data.map((r) => mapSpecialtyRow(r as Record<string, unknown>))
        : baseline.specialties,
    projects,
    projectDocumentation: (docsRes.data ?? []).map((r) =>
      mapDocumentationRow(r as Record<string, unknown>)
    ),
    mediaAssets,
    experience,
    achievements,
    communityActivities,
    contactInformation: contactRes.data
      ? mapContactRow(contactRes.data as Record<string, unknown>)
      : baseline.contactInformation,
    desktopApps:
      desktopAppsRes.data && desktopAppsRes.data.length > 0
        ? desktopAppsRes.data.map((r) => mapDesktopAppRow(r as Record<string, unknown>))
        : baseline.desktopApps,
    reviews,
  };

  return {
    snapshot,
    auditLogs: (auditRes.data ?? []).map((r) => mapAuditLogRow(r as Record<string, unknown>)),
    enquiries,
    enquiriesSchemaReady,
    assistant,
    assistantSchemaReady,
    reviews,
    reviewsSchemaReady,
    stats: {
      publishedProjects: projects.filter((p) => p.status === 'published').length,
      draftProjects: projects.filter((p) => p.status === 'draft').length,
      archivedProjects: projects.filter((p) => p.status === 'archived').length,
      experimentsCount: projects.filter(
        (p) => p.kind === 'experiment' || p.appId === 'experiments'
      ).length,
      publishedCommunity: communityActivities.filter(
        (c) => (c.status ?? (c.published ? 'published' : 'draft')) === 'published'
      ).length,
      draftCommunity: communityActivities.filter(
        (c) => (c.status ?? (c.published ? 'published' : 'draft')) === 'draft'
      ).length,
      mediaAssetsCount: Object.keys(mediaAssets).length,
      experienceCount: experience.length,
      achievementsCount: achievements.length,
      newEnquiriesCount: enquiries.filter((e) => e.status === 'new').length,
      totalEnquiriesCount: enquiries.length,
      approvedReviewsCount: reviews.filter((r) => r.status === 'approved').length,
      pendingReviewsCount: reviews.filter((r) => r.status === 'pending').length,
      draftReviewsCount: reviews.filter((r) => r.status === 'draft').length,
      rejectedReviewsCount: reviews.filter((r) => r.status === 'rejected').length,
      archivedReviewsCount: reviews.filter((r) => r.status === 'archived').length,
    },
  };
}

export async function saveProfile(input: ProfileRecord): Promise<void> {
  const client = requireClient();
  const parsed = profileSchema.parse(input);
  const { error } = await client.from('cms_profile').upsert({
    id: parsed.id,
    full_name: parsed.fullName,
    alias: parsed.alias,
    headline: parsed.headline,
    philosophy: parsed.philosophy,
    summary: parsed.summary,
    biography: parsed.biography ?? null,
    // The bundled fallback portrait id is not a row in cms_media_assets; writing it breaks the FK.
    avatar_asset_id: resolveAvatarAssetIdForSave(
      parsed.avatarAssetId,
      defaultContentRepository.getSnapshot().profile.avatarAssetId
    ),
    location_label: parsed.locationLabel ?? null,
    professional_links: parsed.professionalLinks,
    media_asset_ids: parsed.mediaAssetIds,
  });
  if (error) throw new Error(error.message);
  await logAudit('upsert', 'profile', parsed.id, `Updated profile (${parsed.fullName})`);
  clearPublicContentCache();
}

export async function saveSpecialty(input: SpecialtyRecord): Promise<void> {
  const client = requireClient();
  const parsed = specialtySchema.parse(input);
  const { error } = await client.from('cms_specialties').upsert({
    id: parsed.id,
    app_id: parsed.appId,
    slug: parsed.slug,
    title: parsed.title,
    summary: parsed.summary,
    focus_areas: parsed.focusAreas,
    categories: parsed.categories,
    sort_order: parsed.order,
    published: parsed.published,
  });
  if (error) throw new Error(error.message);
  await logAudit('upsert', 'specialties', parsed.id, `Saved specialty "${parsed.title}"`);
  clearPublicContentCache();
}

export async function saveProject(input: ProjectRecord): Promise<void> {
  const client = requireClient();
  const parsed = projectSchema.parse(input);
  const publishedAt =
    parsed.status === 'published'
      ? parsed.publishedAt || new Date().toISOString()
      : parsed.publishedAt ?? null;

  const { error } = await client.from('cms_projects').upsert({
    id: parsed.id,
    slug: parsed.slug,
    title: parsed.title,
    summary: parsed.summary,
    specialty_id: parsed.specialtyId,
    app_id: parsed.appId,
    kind: parsed.kind,
    category: parsed.category ?? null,
    experiment_status: parsed.experimentStatus ?? null,
    technical_notes: parsed.technicalNotes ?? null,
    status: parsed.status,
    featured: parsed.featured,
    cover_asset_id: parsed.coverAssetId || null,
    gallery_asset_ids: parsed.galleryAssetIds,
    technologies: parsed.technologies,
    repository_url: parsed.repositoryUrl ?? null,
    live_url: parsed.liveUrl ?? null,
    demo_url: parsed.demoUrl ?? null,
    published_at: publishedAt,
  });
  if (error) throw new Error(error.message);
  await logAudit(
    parsed.status === 'published' ? 'publish' : 'save',
    'projects',
    parsed.id,
    `${parsed.status.toUpperCase()}: ${parsed.title}`
  );
  clearPublicContentCache();
}

export async function updateProjectStatus(
  projectId: string,
  title: string,
  status: PublicationStatus
): Promise<void> {
  const client = requireClient();
  const patch: Record<string, unknown> = { status };
  if (status === 'published') {
    patch.published_at = new Date().toISOString();
  }
  const { error } = await client.from('cms_projects').update(patch).eq('id', projectId);
  if (error) throw new Error(error.message);
  await logAudit(status, 'projects', projectId, `Set "${title}" status to ${status}`);
  clearPublicContentCache();
}

export async function deleteProject(projectId: string, title: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('cms_projects').delete().eq('id', projectId);
  if (error) throw new Error(error.message);
  await logAudit('delete', 'projects', projectId, `Deleted project "${title}"`);
  clearPublicContentCache();
}

export async function saveProjectDocumentation(
  input: ProjectDocumentationRecord
): Promise<void> {
  const client = requireClient();
  const parsed = projectDocumentationSchema.parse(input);
  const { error } = await client.from('cms_project_documentation').upsert({
    id: parsed.id,
    project_id: parsed.projectId,
    overview: parsed.overview,
    problem: parsed.problem ?? null,
    objectives: parsed.objectives,
    technologies: parsed.technologies,
    architecture: parsed.architecture ?? null,
    architecture_notes: parsed.architectureNotes,
    implementation: parsed.implementation ?? null,
    challenges: parsed.challenges ?? null,
    results: parsed.results ?? null,
    lessons: parsed.lessons ?? null,
    diagrams: parsed.diagrams,
    references_list: parsed.references,
    code_highlights: parsed.codeHighlights,
    hardware_components: parsed.hardwareComponents,
    sections: parsed.sections,
    media_asset_ids: parsed.mediaAssetIds,
    gallery_asset_ids: parsed.galleryAssetIds,
    repository_url: parsed.repositoryUrl ?? null,
    demo_url: parsed.demoUrl ?? null,
  });
  if (error) throw new Error(error.message);
  await logAudit(
    'upsert',
    'project_documentation',
    parsed.projectId,
    `Updated documentation monograph for project ${parsed.projectId}`
  );
  clearPublicContentCache();
}

export async function uploadMediaAsset(params: {
  file: File;
  title: string;
  alt: string;
  caption?: string;
  aspectRatio: MediaAssetRecord['aspectRatio'];
  visibility: 'public' | 'private';
  folder?: string;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<MediaAssetRecord> {
  const client = requireClient();
  params.onProgress?.(10, 'Validating file signature…');

  const meta = mediaMetadataSchema.parse({
    title: params.title,
    alt: params.alt,
    caption: params.caption,
    aspectRatio: params.aspectRatio,
  });

  const slice = await params.file.slice(0, 32).arrayBuffer();
  const validation = validateMediaBuffer({
    fileName: params.file.name,
    sizeBytes: params.file.size,
    headerBytes: new Uint8Array(slice),
    visibility: params.visibility,
    claimedMime: params.file.type,
  });

  if (!validation.valid || !validation.bucket || !validation.detectedMime || !validation.extension) {
    throw new Error(validation.error ?? 'Media file failed security validation.');
  }

  params.onProgress?.(30, 'Inspecting image dimensions…');
  const dims = await readImageDimensions(params.file);

  const storagePath = generateSafeStoragePath({
    folder: params.folder ?? 'library',
    originalName: params.file.name,
    extension: validation.extension,
  });

  params.onProgress?.(55, `Uploading to ${validation.bucket}…`);
  const { error: uploadError } = await withTimeout(
    client.storage.from(validation.bucket).upload(storagePath, params.file, {
      contentType: validation.detectedMime,
      upsert: false,
    }),
    30_000,
    'storage_upload'
  );

  if (uploadError) {
    throw new Error(`Storage upload rejected: ${uploadError.message}`);
  }

  let resolvedUrl = '';
  if (validation.bucket === 'portfolio-media') {
    const { data: pub } = client.storage.from(validation.bucket).getPublicUrl(storagePath);
    resolvedUrl = pub.publicUrl;
  } else {
    resolvedUrl = `private://${validation.bucket}/${storagePath}`;
  }

  params.onProgress?.(85, 'Saving verified asset metadata…');
  const { data: userData } = await client.auth.getUser();
  const id = `asset-${crypto.randomUUID().slice(0, 12)}`;

  const { data: inserted, error: dbError } = await client
    .from('cms_media_assets')
    .insert({
      id,
      title: meta.title,
      storage_bucket: validation.bucket,
      storage_path: storagePath,
      url: resolvedUrl,
      alt: meta.alt,
      mime_type: validation.detectedMime,
      file_size_bytes: params.file.size,
      width: dims.width ?? null,
      height: dims.height ?? null,
      aspect_ratio: meta.aspectRatio,
      caption: meta.caption ?? null,
      visibility: params.visibility,
      uploaded_by: userData.user?.id ?? null,
    })
    .select('*')
    .single();

  if (dbError) {
    await client.storage.from(validation.bucket).remove([storagePath]);
    throw new Error(`Metadata save failed: ${dbError.message}`);
  }

  await logAudit('upload', 'media_assets', id, `Uploaded ${meta.title} (${validation.bucket})`);
  clearPublicContentCache();
  params.onProgress?.(100, 'Upload complete');
  return mapMediaRow(inserted as Record<string, unknown>);
}

export async function updateMediaMetadata(
  assetId: string,
  patch: { title: string; alt: string; caption?: string; aspectRatio: MediaAssetRecord['aspectRatio'] }
): Promise<void> {
  const client = requireClient();
  const parsed = mediaMetadataSchema.parse(patch);
  const { error } = await client
    .from('cms_media_assets')
    .update({
      title: parsed.title,
      alt: parsed.alt,
      caption: parsed.caption ?? null,
      aspect_ratio: parsed.aspectRatio,
    })
    .eq('id', assetId);
  if (error) throw new Error(error.message);
  await logAudit('update', 'media_assets', assetId, `Renamed/updated media "${parsed.title}"`);
  clearPublicContentCache();
}

async function checkLiveAssetReferences(
  asset: MediaAssetRecord,
  fallbackSnapshot: PortfolioContentSnapshot
): Promise<{ inUse: boolean; references: string[] }> {
  const client = requireClient();
  const [profileRes, projectsRes, docsRes, communityRes, achievementsRes] = await Promise.all([
    client.from('cms_profile').select('avatar_asset_id, media_asset_ids').limit(1).maybeSingle(),
    client.from('cms_projects').select('title, cover_asset_id, gallery_asset_ids'),
    client
      .from('cms_project_documentation')
      .select('project_id, media_asset_ids, gallery_asset_ids, diagrams'),
    client.from('cms_community_activities').select('title, media_asset_ids'),
    client.from('cms_achievements').select('title, media_asset_ids'),
  ]);

  const achErr = achievementsRes.error;
  const achMissingColumn =
    Boolean(achErr) &&
    (achErr?.code === '42703' || /media_asset_ids/i.test(achErr?.message ?? ''));

  const queryErr = [
    profileRes,
    projectsRes,
    docsRes,
    communityRes,
    ...(achMissingColumn ? [] : [achievementsRes]),
  ].find((r) => Boolean(r.error))?.error;
  if (queryErr) {
    throw new Error(
      `Safe delete blocked: could not verify live database references (${queryErr.message}).`
    );
  }

  const references: string[] = [];
  const profileRow = profileRes.data as
    | { avatar_asset_id?: string | null; media_asset_ids?: string[] | null }
    | null;
  if (profileRow?.avatar_asset_id === asset.id) {
    references.push('Profile Avatar');
  }
  if (Array.isArray(profileRow?.media_asset_ids) && profileRow.media_asset_ids.includes(asset.id)) {
    references.push('Profile Media Gallery');
  }

  for (const row of (projectsRes.data ?? []) as Array<{
    title?: string;
    cover_asset_id?: string | null;
    gallery_asset_ids?: string[] | null;
  }>) {
    if (row.cover_asset_id === asset.id) {
      references.push(`Project Cover: ${row.title ?? 'Untitled'}`);
    }
    if (Array.isArray(row.gallery_asset_ids) && row.gallery_asset_ids.includes(asset.id)) {
      references.push(`Project Gallery: ${row.title ?? 'Untitled'}`);
    }
  }

  const targetUrl = asset.url.trim();
  const targetPath = asset.storagePath?.trim();

  for (const row of (docsRes.data ?? []) as Array<{
    project_id?: string;
    media_asset_ids?: string[] | null;
    gallery_asset_ids?: string[] | null;
    diagrams?: Array<{ url?: string }> | null;
  }>) {
    const inIds =
      (Array.isArray(row.media_asset_ids) && row.media_asset_ids.includes(asset.id)) ||
      (Array.isArray(row.gallery_asset_ids) && row.gallery_asset_ids.includes(asset.id));
    if (inIds) {
      references.push(`Documentation (${row.project_id ?? 'unknown'})`);
      continue;
    }
    const inDiagram =
      Array.isArray(row.diagrams) &&
      row.diagrams.some((d) => {
        const dUrl = d?.url?.trim();
        if (!dUrl) return false;
        return (Boolean(targetUrl) && dUrl === targetUrl) || (targetPath !== undefined && targetPath.length > 0 && dUrl.includes(targetPath));
      });
    if (inDiagram) {
      references.push(`Documentation Diagram (${row.project_id ?? 'unknown'})`);
    }
  }

  for (const row of (communityRes.data ?? []) as Array<{
    title?: string;
    media_asset_ids?: string[] | null;
  }>) {
    if (Array.isArray(row.media_asset_ids) && row.media_asset_ids.includes(asset.id)) {
      references.push(`Community: ${row.title ?? 'Untitled'}`);
    }
  }

  if (!achMissingColumn) {
    for (const row of (achievementsRes.data ?? []) as Array<{
      title?: string;
      media_asset_ids?: string[] | null;
    }>) {
      if (Array.isArray(row.media_asset_ids) && row.media_asset_ids.includes(asset.id)) {
        references.push(`Achievement: ${row.title ?? 'Untitled'}`);
      }
    }
  }

  // Merge with local snapshot check as defense-in-depth for unsaved/cached references.
  const localRefs = findAssetReferences(asset.id, fallbackSnapshot);
  const merged = Array.from(new Set([...references, ...localRefs.references]));
  return { inUse: merged.length > 0, references: merged };
}

export async function deleteMediaAsset(
  asset: MediaAssetRecord,
  snapshot: PortfolioContentSnapshot
): Promise<MediaDeleteResult> {
  const client = requireClient();

  const result = await executeMediaDeletion({
    asset,
    checkReferences: () => checkLiveAssetReferences(asset, snapshot),
    deleteDbRow: async (assetId) => {
      const { error } = await client.from('cms_media_assets').delete().eq('id', assetId);
      return { error };
    },
    removeStorageObject: async (bucket, storagePath) => {
      const { data, error } = await client.storage.from(bucket).remove([storagePath]);
      return { removedCount: Array.isArray(data) ? data.length : 0, error };
    },
    onLog: structuredLog,
  });

  await logAudit(
    'delete',
    'media_assets',
    asset.id,
    result.storageCleanupFailed
      ? `Deleted media metadata "${asset.title}" (storage cleanup failed)`
      : `Deleted media asset "${asset.title}"`
  );
  clearPublicContentCache();
  return result;
}

export async function createPrivateMediaSignedUrl(
  storagePath: string,
  expiresInSeconds = 60
): Promise<string> {
  const client = requireClient();
  const { data, error } = await client.storage
    .from('portfolio-private')
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Unable to generate signed URL.');
  }
  return data.signedUrl;
}

export async function saveExperience(input: ExperienceRecord): Promise<void> {
  const client = requireClient();
  const parsed = experienceSchema.parse(input);
  const { error } = await client.from('cms_experience').upsert({
    id: parsed.id,
    role: parsed.role,
    organization: parsed.organization,
    period_label: parsed.periodLabel,
    start_date: parsed.startDate || null,
    end_date: parsed.isCurrent ? null : parsed.endDate || null,
    is_current: parsed.isCurrent,
    summary: parsed.summary,
    highlights: parsed.highlights,
    sort_order: parsed.order,
    published: parsed.published,
  });
  if (error) throw new Error(error.message);
  await logAudit('upsert', 'experience', parsed.id, `${parsed.role} @ ${parsed.organization}`);
  clearPublicContentCache();
}

export async function deleteExperience(id: string, label: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('cms_experience').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await logAudit('delete', 'experience', id, `Deleted experience "${label}"`);
  clearPublicContentCache();
}

function isMissingStoryColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = error.message ?? '';
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /(media_asset_ids|video_url|featured|sort_order)/i.test(msg)
  );
}

export async function saveAchievement(input: AchievementRecord): Promise<void> {
  const client = requireClient();
  const parsed = achievementSchema.parse(input);
  const { error } = await client.from('cms_achievements').upsert({
    id: parsed.id,
    title: parsed.title,
    issuer_or_context: parsed.issuerOrContext ?? null,
    date_label: parsed.dateLabel ?? null,
    summary: parsed.summary,
    verification_url: parsed.verificationUrl ?? null,
    media_asset_ids: parsed.mediaAssetIds ?? [],
    video_url: parsed.videoUrl ?? null,
    featured: Boolean(parsed.featured),
    sort_order: parsed.order,
    published: parsed.published,
  });
  if (error) {
    if (isMissingStoryColumnError(error)) {
      throw new Error(
        'Run migration 0009_events_achievements_stories.sql in Supabase SQL Editor to enable achievement posters, videos, and featured pinning.'
      );
    }
    throw new Error(error.message);
  }
  await logAudit('upsert', 'achievements', parsed.id, `Saved achievement "${parsed.title}"`);
  clearPublicContentCache();
}

export async function deleteAchievement(id: string, title: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('cms_achievements').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await logAudit('delete', 'achievements', id, `Deleted achievement "${title}"`);
  clearPublicContentCache();
}

export async function saveCommunityActivity(input: CommunityActivityRecord): Promise<void> {
  const client = requireClient();
  const parsed = communityActivitySchema.parse(input);
  const isPublished = parsed.status === 'published' && parsed.published;
  const { error } = await client.from('cms_community_activities').upsert({
    id: parsed.id,
    activity_type: parsed.activityType,
    title: parsed.title,
    organization_or_venue: parsed.organizationOrVenue ?? null,
    role_label: parsed.roleLabel ?? null,
    date_label: parsed.dateLabel,
    summary: parsed.summary,
    impact_notes: parsed.impactNotes ?? null,
    participants_or_reach: parsed.participantsOrReach ?? null,
    media_asset_ids: parsed.mediaAssetIds ?? [],
    external_url: parsed.externalUrl ?? null,
    video_url: parsed.videoUrl ?? null,
    featured: Boolean(parsed.featured),
    sort_order: parsed.order ?? 0,
    status: parsed.status,
    published: isPublished,
  });
  if (error) {
    if (isMissingStoryColumnError(error)) {
      throw new Error(
        'Run migration 0009_events_achievements_stories.sql in Supabase SQL Editor to enable event videos, featured pinning, and ordering.'
      );
    }
    throw new Error(error.message);
  }
  await logAudit(
    parsed.status,
    'community_activities',
    parsed.id,
    `${parsed.status.toUpperCase()}: ${parsed.title}`
  );
  clearPublicContentCache();
}

export async function deleteCommunityActivity(id: string, title: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('cms_community_activities').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await logAudit('delete', 'community_activities', id, `Deleted community activity "${title}"`);
  clearPublicContentCache();
}

export async function saveContactInformation(input: ContactInformationRecord): Promise<void> {
  const client = requireClient();
  const parsed = contactInformationSchema.parse(input);
  const { error } = await client.from('cms_contact_information').upsert({
    id: parsed.id,
    primary_email: parsed.primaryEmail,
    inquiry_topics: parsed.inquiryTopics,
    availability_note: parsed.availabilityNote,
    channels: parsed.channels,
    preferences: parsed.preferences ?? {},
  });
  if (error) throw new Error(error.message);
  await logAudit('upsert', 'contact_information', parsed.id, 'Updated public contact channels');
  clearPublicContentCache();
}

export async function saveAssistantConfig(input: AssistantConfigRecord): Promise<void> {
  const client = requireClient();
  const parsed = assistantConfigSchema.parse(input);
  const { error } = await client.from('cms_assistant').upsert({
    id: parsed.id,
    enabled: parsed.enabled,
    name: parsed.name,
    greeting: parsed.greeting,
    faqs: parsed.faqs,
  });
  if (error) throw new Error(error.message);
  await logAudit('upsert', 'assistant', parsed.id, 'Updated assistant bot content');
  clearPublicContentCache();
}

export async function saveDesktopAppConfig(input: DesktopAppConfigRecord): Promise<void> {
  const client = requireClient();
  const parsed = desktopAppConfigSchema.parse(input);
  const { error } = await client.from('cms_desktop_app_config').upsert({
    app_id: parsed.appId,
    title: parsed.title,
    short_label: parsed.shortLabel,
    subtitle: parsed.subtitle,
    icon_key: parsed.iconKey ?? parsed.appId,
    category: parsed.category,
    sort_order: parsed.order,
    enabled: parsed.enabled,
    show_on_desktop: parsed.showOnDesktop,
    pinned_to_taskbar: parsed.pinnedToTaskbar,
    pinned_to_start: parsed.pinnedToStart,
    default_size: parsed.defaultSize,
    default_position_offset: parsed.defaultPositionOffset,
    cms_collection_key: input.cmsCollectionKey,
  });
  if (error) throw new Error(error.message);
  await logAudit('update', 'desktop_app_config', parsed.appId, `Configured app "${parsed.title}"`);
  clearPublicContentCache();
}

export async function updateContactEnquiry(
  id: string,
  patch: { status: ContactEnquiryStatus; adminNotes?: string; markReadNow?: boolean }
): Promise<void> {
  const client = requireClient();
  const parsed = contactEnquiryUpdateSchema.parse({
    status: patch.status,
    adminNotes: patch.adminNotes,
  });

  const payload: Record<string, unknown> = {
    status: parsed.status,
    admin_notes: parsed.adminNotes ?? null,
  };

  if (patch.markReadNow || parsed.status === 'read') {
    payload.read_at = new Date().toISOString();
  }
  if (parsed.status === 'archived') {
    payload.archived_at = new Date().toISOString();
  } else {
    payload.archived_at = null;
  }

  const { error } = await client.from('cms_contact_enquiries').update(payload).eq('id', id);
  if (error) throw new Error(error.message);
  await logAudit('update', 'contact_enquiries', id, `Updated enquiry status to ${parsed.status}`);
}

export async function deleteContactEnquiry(id: string, senderName: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('cms_contact_enquiries').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await logAudit('delete', 'contact_enquiries', id, `Deleted enquiry from "${senderName}"`);
}

export async function saveClientReview(input: ClientReviewInput): Promise<ClientReviewRecord> {
  const client = requireClient();
  const parsed = clientReviewSchema.parse(input);
  const shouldFeature = parsed.status === 'approved' && parsed.featured;

  const payload: Record<string, unknown> = {
    client_name: parsed.clientName,
    organisation: parsed.organisation ?? null,
    service_or_project: parsed.serviceOrProject ?? null,
    review_text: parsed.reviewText,
    rating: parsed.rating,
    status: parsed.status,
    // Apply featured via the atomic RPC after save so single-featured invariants hold cleanly.
    featured: false,
    sort_order: parsed.order,
    approved_at: parsed.status === 'approved' ? new Date().toISOString() : null,
  };

  let savedRow: Record<string, unknown> | null = null;

  if (parsed.id) {
    // Preserve original approved_at when editing an already-approved review.
    delete payload.approved_at;
    if (parsed.status === 'draft' || parsed.status === 'pending' || parsed.status === 'rejected') {
      payload.approved_at = null;
    }
    if (parsed.status === 'rejected') {
      payload.rejected_at = new Date().toISOString();
    } else {
      payload.rejected_at = null;
    }
    const { data, error } = await client
      .from('cms_reviews')
      .update(payload)
      .eq('id', parsed.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    savedRow = data as Record<string, unknown>;
  } else {
    const { data, error } = await client
      .from('cms_reviews')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    savedRow = data as Record<string, unknown>;
  }

  let mapped = mapReviewRow(savedRow);

  if (shouldFeature) {
    mapped = await setFeaturedClientReview(mapped.id, true);
  } else if (parsed.id && !shouldFeature && mapped.featured) {
    mapped = await setFeaturedClientReview(mapped.id, false);
  } else {
    await logAudit(parsed.id ? 'update' : 'insert', 'cms_reviews', mapped.id, `Saved review for "${mapped.clientName}"`);
    clearPublicContentCache();
  }

  return mapped;
}

export async function setClientReviewStatus(
  id: string,
  status: ClientReviewStatus
): Promise<ClientReviewRecord> {
  const client = requireClient();
  const payload: Record<string, unknown> = {
    status,
  };
  if (status !== 'approved') {
    payload.featured = false;
  }
  if (status === 'draft' || status === 'pending' || status === 'rejected') {
    payload.approved_at = null;
  } else if (status === 'approved') {
    payload.approved_at = new Date().toISOString();
  }
  payload.rejected_at = status === 'rejected' ? new Date().toISOString() : null;

  const { data, error } = await client
    .from('cms_reviews')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);

  const mapped = mapReviewRow(data as Record<string, unknown>);
  await logAudit('update', 'cms_reviews', mapped.id, `Changed review status to ${status}`);
  clearPublicContentCache();
  return mapped;
}

export async function setFeaturedClientReview(
  id: string,
  featured: boolean
): Promise<ClientReviewRecord> {
  const client = requireClient();
  const { data, error } = await client.rpc('set_featured_client_review', {
    target_review_id: id,
    should_feature: featured,
  });
  if (error) throw new Error(error.message);

  const mapped = mapReviewRow(data as Record<string, unknown>);
  await logAudit(
    'update',
    'cms_reviews',
    mapped.id,
    featured ? `Featured review from "${mapped.clientName}"` : `Unfeatured review from "${mapped.clientName}"`
  );
  clearPublicContentCache();
  return mapped;
}

export async function deleteClientReview(id: string, clientName: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('cms_reviews').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await logAudit('delete', 'cms_reviews', id, `Deleted review from "${clientName}"`);
  clearPublicContentCache();
}

export function buildCmsBackupExport(
  data: AdminWorkspaceData,
  adminEmail: string
): CmsBackupExportPayload {
  return {
    schemaVersion: 5,
    exportedAt: new Date().toISOString(),
    source: 'jeycyn-os-private-cms',
    exportedBy: adminEmail,
    collections: {
      ...data.snapshot,
      enquiries: data.enquiries,
    },
  };
}
