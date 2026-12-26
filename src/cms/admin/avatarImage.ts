import { computeSquareCrop } from '../avatarUtils';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SOURCE_BYTES = 20 * 1024 * 1024; // phone photos are often 3-8 MB; we shrink them below

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

/**
 * Centre-crops the chosen photo to a square, scales it down to at most 800px and re-encodes it
 * (WebP, falling back to JPEG). Result is typically 20-80 KB, so the site stays fast.
 * Browser-only: uses canvas.
 */
export async function prepareAvatarFile(file: File): Promise<File> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    throw new Error('Choose a JPG, PNG or WebP image.');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('That photo is larger than 20 MB. Pick a smaller one.');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This image could not be read. Try a different photo.');
  }

  try {
    const crop = computeSquareCrop(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = crop.outSize;
    canvas.height = crop.outSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser could not process the image.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.side, crop.side, 0, 0, crop.outSize, crop.outSize);

    let blob = await canvasToBlob(canvas, 'image/webp', 0.88);
    // Some browsers silently return PNG when they cannot encode WebP.
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    }
    if (!blob) throw new Error('Image conversion failed.');

    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `profile-picture.${ext}`, { type: blob.type });
  } finally {
    bitmap.close();
  }
}
