import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { IPet } from '../models/pet';
import { PhotoCaptureKind, PhotoCaptureTarget } from '../models/photo-capture';
import { MAX_PET_PHOTOS, petImageUrl, petPhotosInOrder } from '../utils/pet-photos';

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
