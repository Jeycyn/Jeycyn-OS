import { PortfolioContentSnapshot } from './schema';

export type SafeMediaMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'
  | 'image/avif'
  | 'application/pdf';

export interface MediaValidationResult {
  valid: boolean;
  error?: string;
  detectedMime?: SafeMediaMime;
  extension?: string;
  bucket?: 'portfolio-media' | 'portfolio-private';
}

export const MAX_PUBLIC_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PRIVATE_DOC_BYTES = 20 * 1024 * 1024; // 20 MB

/**
 * Inspect binary magic-byte signatures instead of trusting browser-reported file.type.
 * Blocks HTML, SVG scripts, executables, and polyglots masquerading as images/PDFs.
 */
export function detectMimeFromMagicBytes(bytes: Uint8Array): {
  mime: SafeMediaMime;
  extension: string;
} | null {
  if (bytes.length < 4) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', extension: 'png' };
  }

  // GIF87a / GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { mime: 'image/gif', extension: 'gif' };
  }

  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', extension: 'webp' };
  }

  // AVIF (ISO BMFF): ....ftyp followed by 'avif' or 'avis' major/compatible brand
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70    // p
  ) {
    const scanLimit = Math.min(bytes.length - 4, 28);
    for (let offset = 8; offset <= scanLimit; offset += 4) {
      const isAvifBrand =
        bytes[offset] === 0x61 && // a
        bytes[offset + 1] === 0x76 && // v
        bytes[offset + 2] === 0x69 && // i
        (bytes[offset + 3] === 0x66 || bytes[offset + 3] === 0x73); // f or s
      if (isAvifBrand) {
        return { mime: 'image/avif', extension: 'avif' };
      }
    }
  }

  // PDF: %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { mime: 'application/pdf', extension: 'pdf' };
  }

  return null;
}

export function validateMediaBuffer(params: {
  fileName: string;
  sizeBytes: number;
  headerBytes: Uint8Array;
  visibility: 'public' | 'private';
  claimedMime?: string;
}): MediaValidationResult {
  const { fileName, sizeBytes, headerBytes, visibility, claimedMime } = params;

  if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
    return { valid: false, error: 'Invalid filename: path separators and traversal segments are blocked.' };
  }

  if (sizeBytes <= 0) {
    return { valid: false, error: 'File is empty.' };
  }

  const maxBytes = visibility === 'public' ? MAX_PUBLIC_MEDIA_BYTES : MAX_PRIVATE_DOC_BYTES;
  if (sizeBytes > maxBytes) {
    return {
      valid: false,
      error: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit for ${visibility} storage.`,
    };
  }

  const detected = detectMimeFromMagicBytes(headerBytes);
  if (!detected) {
    return {
      valid: false,
      error:
        'Unrecognized or disallowed file signature. Only verified JPEG, PNG, WebP, GIF, AVIF (public) or JPEG, PNG, WebP, PDF (private) are permitted.',
    };
  }

  if (visibility === 'public' && detected.mime === 'application/pdf') {
    return {
      valid: false,
      error: 'PDF documents must be uploaded to the private storage bucket, not public media.',
    };
  }

  if (visibility === 'private' && (detected.mime === 'image/gif' || detected.mime === 'image/avif')) {
    return {
      valid: false,
      error: `${detected.mime} is not permitted in private storage. Use JPEG, PNG, WebP, or PDF.`,
    };
  }

  if (claimedMime && claimedMime !== '' && claimedMime !== detected.mime) {
    // Allow image/jpg alias for image/jpeg
    const normalizedClaimed = claimedMime === 'image/jpg' ? 'image/jpeg' : claimedMime;
    if (normalizedClaimed !== detected.mime) {
      return {
        valid: false,
        error: `MIME mismatch detected (claimed ${claimedMime}, binary header is ${detected.mime}).`,
      };
    }
  }

  return {
    valid: true,
    detectedMime: detected.mime,
    extension: detected.extension,
    bucket: visibility === 'public' ? 'portfolio-media' : 'portfolio-private',
  };
}

export function generateSafeStoragePath(params: {
  folder: string;
  originalName: string;
  extension: string;
  uuid?: string;
}): string {
  const cleanFolder = params.folder
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '')
    .slice(0, 40) || 'uploads';

  const baseName = params.originalName
    .replace(/\.[^/.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'asset';

  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const unique =
    params.uuid ??
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

  return `${cleanFolder}/${yyyy}/${mm}/${unique}-${baseName}.${params.extension}`;
}

export interface AssetReferenceCheck {
  inUse: boolean;
  references: string[];
}

/**
 * Prevents accidental or unauthorized deletion of media assets actively linked in CMS records.
 */
export function findAssetReferences(
  assetId: string,
  snapshot: PortfolioContentSnapshot
): AssetReferenceCheck {
  const references: string[] = [];

  if (snapshot.profile.avatarAssetId === assetId) {
    references.push('Profile Avatar');
  }
  if (snapshot.profile.mediaAssetIds?.includes(assetId)) {
    references.push('Profile Media Gallery');
  }

  for (const project of snapshot.projects) {
    if (project.coverAssetId === assetId) {
      references.push(`Project Cover: ${project.title}`);
    }
    if (project.galleryAssetIds?.includes(assetId)) {
      references.push(`Project Gallery: ${project.title}`);
    }
  }

  const targetAsset = snapshot.mediaAssets[assetId];

  for (const doc of snapshot.projectDocumentation) {
    if (doc.mediaAssetIds.includes(assetId) || doc.galleryAssetIds?.includes(assetId)) {
      references.push(`Documentation (${doc.projectId})`);
      continue;
    }
    if (targetAsset && doc.diagrams && doc.diagrams.length > 0) {
      const targetUrl = targetAsset.url.trim();
      const targetPath = targetAsset.storagePath?.trim();
      const usedInDiagram = doc.diagrams.some((diagram) => {
        const dUrl = diagram.url?.trim();
        if (!dUrl) return false;
        if (targetUrl && dUrl === targetUrl) return true;
        if (targetPath && dUrl.includes(targetPath)) return true;
        return false;
      });
      if (usedInDiagram) {
        references.push(`Documentation Diagram (${doc.projectId})`);
      }
    }
  }

  for (const activity of snapshot.communityActivities) {
    if (activity.mediaAssetIds?.includes(assetId)) {
      references.push(`Community: ${activity.title}`);
    }
  }

  for (const achievement of snapshot.achievements) {
    if (achievement.mediaAssetIds?.includes(assetId)) {
      references.push(`Achievement: ${achievement.title}`);
    }
  }

  return {
    inUse: references.length > 0,
    references,
  };
}

/**
 * Returns uploaded media assets that are not currently referenced by profile,
 * projects, project documentation, community activities, or achievements.
 */
export function getOrphanMediaAssets(snapshot: PortfolioContentSnapshot) {
  return Object.values(snapshot.mediaAssets).filter((asset) => {
    const isUploadedAsset = Boolean(asset.storageBucket && asset.storagePath);
    if (!isUploadedAsset) return false;
    return !findAssetReferences(asset.id, snapshot).inUse;
  });
}
