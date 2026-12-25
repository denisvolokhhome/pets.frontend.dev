import { HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';

/**
 * "Upload from phone": a QR code on the desktop opens a camera page for one record
 * on the user's phone; each shot taken there is uploaded to that record right away.
 *
 * Each record type, and what is added to it, is a kind. To add one (Offspring…), add it
 * here, register a PhotoCaptureTarget in PhotoCaptureService and add its route
 * (the path below with `data: { photoCaptureKind }`).
 */
export type PhotoCaptureKind = 'pet' | 'pet-document';

/** Phone page of each kind: `<base>/<id>/<page>`. */
const ROUTES: Record<PhotoCaptureKind, { base: string; page: string }> = {
  'pet': { base: '/pets', page: 'photos/capture' },
  'pet-document': { base: '/pets', page: 'documents/capture' },
};

/** Phone page for one record. Only these app paths go into the sign-in code. */
export function photoCapturePath(kind: PhotoCaptureKind, id: string | number): string {
  const { base, page } = ROUTES[kind];
  return `${base}/${encodeURIComponent(String(id))}/${page}`;
}

/** A photo or document already stored on the record. */
export interface CapturePhoto {
  id: string | number;
  /** Image to show; null when the file isn't an image (a PDF). */
  url: string | null;
  name?: string;
}

/** The record photos are added to, as the phone page shows it. */
export interface CaptureSubject {
  name: string;
  photos: CapturePhoto[];
}

/** How the phone page loads a record and uploads one photo to it. */
export interface PhotoCaptureTarget {
  /** Photo (or document) limit per record (the backend enforces it too). */
  readonly max: number;
  /** 'pet' → "pet": used in messages such as "This pet isn't in your account". */
  readonly noun: string;
  /** What one shot becomes. Documents are shown whole and get a name of their own. */
  readonly itemNoun: 'photo' | 'document';
  /** Where "Done" leads on the phone. */
  readonly backPath: string;
  load(id: string): Observable<CaptureSubject>;
  /** One photo, with upload progress events. */
  upload(id: string, file: File): Observable<HttpEvent<unknown>>;
}
