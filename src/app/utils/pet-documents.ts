import { environment } from 'src/environments/environment';
import { PetDocument } from '../models/pet-document';
import { isHeic, preparePhoto } from './prepare-photo';

/** Same limits as the backend's pet document upload. */
export const MAX_PET_DOCUMENTS = 10;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/webp'];
export const DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.gif,.webp';

/** Why a file can't be stored as a document, or null if it can. */
export function documentProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (!DOCUMENT_TYPES.includes(file.type)) return 'Only PDF and image files are allowed.';
  if (file.size > MAX_DOCUMENT_BYTES) return 'File size must be under 10MB.';
  return null;
}

/**
 * The file as it can be stored; throws an Error with a readable message when it can't.
 * HEIC photos are converted and images over the size limit are scaled down.
 */
export async function prepareDocument(file: File): Promise<File> {
  const canShrink = isHeic(file) || (file.type.startsWith('image/') && file.size > MAX_DOCUMENT_BYTES);
  const prepared = canShrink ? await preparePhoto(file) : file;
  const problem = documentProblem(prepared);
  if (problem) throw new Error(problem);
  return prepared;
}

export function petDocumentUrl(doc: Pick<PetDocument, 'file_url'>): string {
  return `${environment.API_HOST}/${doc.file_url.replace(/^\//, '')}`;
}

/** Phone cameras call every shot "image.jpg": "Scan 2026-12-25 14.05.33.jpg" tells pages apart. */
export function scanName(file: Pick<File, 'type'>, at = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  return `Scan ${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} `
    + `${two(at.getHours())}.${two(at.getMinutes())}.${two(at.getSeconds())}.${ext}`;
}
