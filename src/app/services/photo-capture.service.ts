import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { IPet } from '../models/pet';
import { PhotoCaptureKind, PhotoCaptureTarget } from '../models/photo-capture';
import { PetDocument } from '../models/pet-document';
import { MAX_PET_DOCUMENTS, petDocumentUrl } from '../utils/pet-documents';
import { MAX_PET_PHOTOS, petImageUrl, petPhotosInOrder } from '../utils/pet-photos';

/** The record types the phone photo page can add photos to. */
@Injectable({ providedIn: 'root' })
export class PhotoCaptureService {
  private readonly targets: Record<PhotoCaptureKind, PhotoCaptureTarget>;

  constructor(private http: HttpClient) {
    const api = environment.API_URL;
    const petUrl = (id: string) => `${api}/pets/${encodeURIComponent(id)}`;
    const uploadTo = (url: string, file: File) => {
      const body = new FormData();
      body.append('file', file);
      return this.http.post(url, body, { reportProgress: true, observe: 'events' });
    };
    this.targets = {
      'pet': {
        max: MAX_PET_PHOTOS,
        noun: 'pet',
        itemNoun: 'photo',
        backPath: '/pets',
        // GET /pets/:id answers 404 for a pet of another account
        load: id => this.http.get<IPet>(petUrl(id)).pipe(
          map(pet => ({
            name: pet.name,
            photos: petPhotosInOrder(pet).map(img => ({ id: img.id, url: petImageUrl(img) })),
          })),
        ),
        upload: (id, file) => uploadTo(`${petUrl(id)}/image`, file),
      },
      'pet-document': {
        max: MAX_PET_DOCUMENTS,
        noun: 'pet',
        itemNoun: 'document',
        backPath: '/pets',
        load: id => forkJoin({
          pet: this.http.get<IPet>(petUrl(id)),
          docs: this.http.get<PetDocument[]>(`${petUrl(id)}/documents`),
        }).pipe(
          map(({ pet, docs }) => ({
            name: pet.name,
            photos: docs.map(doc => ({
              id: doc.id, name: doc.file_name, url: doc.file_type.startsWith('image/') ? petDocumentUrl(doc) : null,
            })),
          })),
        ),
        upload: (id, file) => uploadTo(`${petUrl(id)}/documents`, file),
      },
    };
  }

  target(kind: PhotoCaptureKind): PhotoCaptureTarget | null {
    return this.targets[kind] ?? null;
  }
}
