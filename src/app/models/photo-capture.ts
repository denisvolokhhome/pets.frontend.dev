import { HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';

/**
 * "Upload from phone": a QR code on the desktop opens a camera page for one record
 * on the user's phone; each photo taken there is uploaded to that record right away.
 *
 * Each record type with photos is a kind. To add one (Create Pet, Offspring…), add it
 * here, register a PhotoCaptureTarget in PhotoCaptureService and add its route
 * (`<base>/:id/photos/capture` with `data: { photoCaptureKind }`).
 */
export type PhotoCaptureKind = 'pet';

/** Route base for each kind: the phone page is `<base>/<id>/photos/capture`. */
const BASE: Record<PhotoCaptureKind, string> = {
  pet: '/pets',
};

/** Phone page for one record. Only these app paths go into the sign-in code. */
export function photoCapturePath(kind: PhotoCaptureKind, id: string | number): string {
  return `${BASE[kind]}/${encodeURIComponent(String(id))}/photos/capture`;
}

export interface CapturePhoto {
  id: string | number;
  url: string;
}

/** The record photos are added to, as the phone page shows it. */
export interface CaptureSubject {
  name: string;
  photos: CapturePhoto[];
}

/** How the phone page loads a record and uploads one photo to it. */
export interface PhotoCaptureTarget {
  /** Photo limit per record (the backend enforces it too). */
  readonly max: number;
  /** 'pet' → "pet": used in messages such as "This pet isn't in your account". */
  readonly noun: string;
  /** Where "Done" leads on the phone. */
  readonly backPath: string;
  load(id: string): Observable<CaptureSubject>;
  /** One photo, with upload progress events. */
  upload(id: string, file: File): Observable<HttpEvent<unknown>>;
}
