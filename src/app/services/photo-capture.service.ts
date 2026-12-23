import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { IPet, IPetImage } from '../models/pet';
import { PhotoCaptureKind, PhotoCaptureTarget } from '../models/photo-capture';

/** Same limit as the pet forms and the backend's upload endpoint. */
export const MAX_PET_PHOTOS = 5;

/** Absolute URL of a stored pet photo (new `image_url` or legacy `image_path`). */
export function petImageUrl(img: { image_url?: string; image_path?: string }): string {
  if (img.image_url) return /^https?:\/\//.test(img.image_url) ? img.image_url : `${environment.API_HOST}${img.image_url}`;
  return img.image_path ? `${environment.API_HOST}/storage/${img.image_path}` : '';
}

/** Stored pet photos with the primary one first, as the edit dialog shows them. */
export function petPhotosInOrder(pet: IPet): IPetImage[] {
  const images = pet.images ?? [];
  const primary = images.find(img => img.is_primary);
  return primary ? [primary, ...images.filter(img => img !== primary)] : images;
}

/** The record types the phone photo page can add photos to. */
@Injectable({ providedIn: 'root' })
export class PhotoCaptureService {
  private readonly targets: Record<PhotoCaptureKind, PhotoCaptureTarget>;

  constructor(private http: HttpClient) {
    const api = environment.API_URL;
    this.targets = {
      pet: {
        max: MAX_PET_PHOTOS,
        noun: 'pet',
        backPath: '/pets',
        // GET /pets/:id answers 404 for a pet of another account
        load: id => this.http.get<IPet>(`${api}/pets/${encodeURIComponent(id)}`).pipe(
          map(pet => ({
            name: pet.name,
            photos: petPhotosInOrder(pet).map(img => ({ id: img.id, url: petImageUrl(img) })),
          })),
        ),
        upload: (id, file) => {
          const body = new FormData();
          body.append('file', file);
          return this.http.post(`${api}/pets/${encodeURIComponent(id)}/image`, body,
            { reportProgress: true, observe: 'events' });
        },
      },
    };
  }

  target(kind: PhotoCaptureKind): PhotoCaptureTarget | null {
    return this.targets[kind] ?? null;
  }
}
