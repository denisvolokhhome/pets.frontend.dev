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

/** A stored pet photo as the pet dialogs and the photo uploader see it. */
export interface StoredPetPhoto {
  /** null: a legacy single image that can't be changed. */
  id: number | null;
  url: string;
  is_primary: boolean;
}

/**
 * Takes photos added elsewhere (the phone) into a list on screen without disturbing it:
 * the order stays, new photos go to the end, gone ones drop out. Null if nothing changed.
 */
export function mergeStoredPhotos(onScreen: StoredPetPhoto[], fresh: IPet): StoredPetPhoto[] | null {
  const server = petPhotosInOrder(fresh);
  const byId = new Map(server.map(img => [img.id, img]));
  const current = onScreen.filter(img => img.id !== null);
  if (current.length === server.length && current.every(img => byId.has(img.id!))) return null;
  const known = new Set(current.map(img => img.id));
  const kept = current.filter(img => byId.has(img.id!)).map(img => ({ ...img, is_primary: byId.get(img.id!)!.is_primary }));
  const added = server.filter(img => !known.has(img.id)).map(img => ({ id: img.id, url: petImageUrl(img), is_primary: img.is_primary }));
  // The first upload to a pet without photos becomes its main photo on the server
  return primaryFirst([...kept, ...added]);
}

/**
 * Reads the ids of a list, as the same array until the list is replaced, so the phone
 * button (an input) sees real changes only.
 */
export function idsOf<T extends { id: number | null }>(): (list: T[]) => number[] {
  let from: T[] | null = null;
  let ids: number[] = [];
  return list => {
    if (list !== from) {
      from = list;
      ids = list.map(item => item.id).filter((id): id is number => id !== null);
    }
    return ids;
  };
}
