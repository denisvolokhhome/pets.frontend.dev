import { environment } from 'src/environments/environment';
import { IPet, IPetImage } from '../models/pet';

/** Same limit as the backend's pet image upload. */
export const MAX_PET_PHOTOS = 5;

/** Absolute URL of a stored pet photo (new `image_url` or legacy `image_path`). */
export function petImageUrl(img: { image_url?: string; image_path?: string }): string {
  if (img.image_url) return /^https?:\/\//.test(img.image_url) ? img.image_url : `${environment.API_HOST}${img.image_url}`;
  return img.image_path ? `${environment.API_HOST}/storage/${img.image_path}` : '';
}

/** The primary photo first, the rest in their order. */
export function primaryFirst<T extends { is_primary: boolean }>(photos: T[]): T[] {
  const primary = photos.find(p => p.is_primary);
  return primary && photos[0] !== primary ? [primary, ...photos.filter(p => p !== primary)] : photos;
}

/** Stored pet photos with the primary one first, as the edit dialog shows them. */
export function petPhotosInOrder(pet: IPet): IPetImage[] {
  return primaryFirst(pet.images ?? []);
}
