/**
 * Gets a photo ready for the image upload endpoints, which take JPEG, PNG and WebP
 * up to 10 MB (and resize to 1920 px on the server anyway).
 *
 * HEIC/HEIF (iPhone "High Efficiency" photos, some Android phones) is converted to
 * JPEG in the browser; that works where the browser can decode it (Safari). Big
 * photos are scaled down first so they upload faster over a phone connection.
 */

export const UPLOADABLE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** Larger photos are re-encoded before upload. */
export const REENCODE_OVER_BYTES = 4 * 1024 * 1024;
export const MAX_SIDE_PX = 2560;
const JPEG_QUALITY = 0.86;

export type PhotoPrepFailure = 'heic' | 'type';

export class PhotoPrepError extends Error {
  constructor(readonly reason: PhotoPrepFailure) {
    super(reason === 'heic'
      ? "This browser can't convert HEIC photos. Set the camera to “Most Compatible” or pick a JPG."
      : 'This file isn\'t a photo we can use. Pick a JPG, PNG or HEIC photo.');
  }
}

export function isHeic(file: Pick<File, 'type' | 'name'>): boolean {
  return /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

/** Whether the file has to go through a canvas before upload. */
export function needsReencode(file: Pick<File, 'type' | 'name' | 'size'>): boolean {
  return isHeic(file) || !UPLOADABLE_TYPES.includes(file.type) || file.size > REENCODE_OVER_BYTES;
}

/** Fits `w×h` into `max×max`, keeping the aspect ratio; never scales up. */
export function fitWithin(w: number, h: number, max = MAX_SIDE_PX): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

export function jpegName(name: string): string {
  const base = (name || 'photo').replace(/\.[^.]+$/, '');
  return `${base || 'photo'}.jpg`;
}

/** The file as it should be uploaded; throws PhotoPrepError when it can't be used. */
export async function preparePhoto(file: File): Promise<File> {
  if (!needsReencode(file)) return file;
  try {
    return await reencode(file);
  } catch {
    if (isHeic(file)) throw new PhotoPrepError('heic');
    if (!UPLOADABLE_TYPES.includes(file.type)) throw new PhotoPrepError('type');
    return file;  // a big JPEG/PNG the canvas choked on: the server can still take it
  }
}

async function reencode(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();  // <img> applies the EXIF orientation, unlike a raw bitmap
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
    if (!width || !height) throw new Error('empty image');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) throw new Error('encode failed');
    return new File([blob], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified });
  } finally {
    URL.revokeObjectURL(url);
  }
}
