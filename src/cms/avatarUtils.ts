/**
 * Pure helpers for the profile-picture feature (no DOM access, unit-testable).
 */

/** Largest side, in pixels, of the stored profile picture. 800px stays sharp on retina avatars. */
export const AVATAR_OUTPUT_SIZE = 800;

export interface SquareCrop {
  /** Source X/Y of the centred square. */
  sx: number;
  sy: number;
  /** Side length of the square cut from the source. */
  side: number;
  /** Side length of the exported image (never upscales). */
  outSize: number;
}

export function computeSquareCrop(
  width: number,
  height: number,
  maxOutput: number = AVATAR_OUTPUT_SIZE
): SquareCrop {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Image has invalid dimensions.');
  }
  const side = Math.min(width, height);
  return {
    sx: Math.round((width - side) / 2),
    sy: Math.round((height - side) / 2),
    side,
    outSize: Math.min(side, maxOutput),
  };
}

/** Placeholder id older versions of the app used when no avatar was stored. Never a real row. */
export const LEGACY_BUNDLED_AVATAR_ID = 'asset-profile-portrait';

/** "Jeycyn Jeff" -> "JJ", "Madonna" -> "M", "" -> "?" (used when there is no picture). */
export function getInitials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = Array.from(words[0])[0] ?? '';
  const second = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  return (first + second).toUpperCase();
}

/**
 * Decide which value to send to cms_profile.avatar_asset_id.
 *
 * Placeholder ids (empty, the legacy bundled id, or `bundledId`) are not rows in cms_media_assets.
 * Writing them would violate the foreign key, so they - and any id that is not a known media
 * asset - become `null` (= "no picture, show initials").
 */
export function resolveAvatarAssetIdForSave(
  candidate: string | null | undefined,
  bundledId: string = LEGACY_BUNDLED_AVATAR_ID,
  knownAssetIds?: Iterable<string>
): string | null {
  const id = (candidate ?? '').trim();
  if (!id || id === bundledId || id === LEGACY_BUNDLED_AVATAR_ID) return null;
  if (knownAssetIds && !new Set(knownAssetIds).has(id)) return null;
  return id;
}
