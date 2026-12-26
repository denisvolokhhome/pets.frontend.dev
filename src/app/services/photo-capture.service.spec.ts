import { TestBed } from '@angular/core/testing';
import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';
import { photoCapturePath } from '../models/photo-capture';
import { PhotoCaptureService } from './photo-capture.service';
import { MAX_PET_PHOTOS, petImageUrl, petPhotosInOrder } from '../utils/pet-photos';

describe('photo capture', () => {
  it('builds the phone page path for a record', () => {
    expect(photoCapturePath('pet', 'abc-1')).toBe('/pets/abc-1/photos/capture');
    expect(photoCapturePath('pet-document', 'abc-1')).toBe('/pets/abc-1/documents/capture');
    expect(photoCapturePath('pet', 'a/b')).toBe('/pets/a%2Fb/photos/capture');
  });

  it('resolves pet photo URLs against the API host', () => {
    expect(petImageUrl({ image_url: '/storage/app/a.png' })).toBe(`${environment.API_HOST}/storage/app/a.png`);
    expect(petImageUrl({ image_url: 'https://cdn.example/a.png' })).toBe('https://cdn.example/a.png');
    expect(petImageUrl({ image_path: 'app/b.png' })).toBe(`${environment.API_HOST}/storage/app/b.png`);
    expect(petImageUrl({})).toBe('');
  });

  it('puts the primary photo first', () => {
    const images = [{ id: 1, is_primary: false }, { id: 2, is_primary: true }, { id: 3, is_primary: false }] as any;
    expect(petPhotosInOrder({ images } as any).map(i => i.id)).toEqual([2, 1, 3]);
  });

  describe('PhotoCaptureService pet target', () => {
    let service: PhotoCaptureService;
    let http: HttpTestingController;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      service = TestBed.inject(PhotoCaptureService);
      http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('loads the pet with its photos in display order', () => {
      const target = service.target('pet')!;
      expect(target.max).toBe(MAX_PET_PHOTOS);
      let subject: any;
      target.load('p-1').subscribe(s => subject = s);
      http.expectOne(`${environment.API_URL}/pets/p-1`).flush({
        name: 'Luna', images: [{ id: 1, image_url: '/s/1.png', is_primary: false }, { id: 2, image_url: '/s/2.png', is_primary: true }],
      });
      expect(subject.name).toBe('Luna');
      expect(subject.photos.map((p: any) => p.id)).toEqual([2, 1]);
    });

    it('uploads one photo as multipart with progress events', () => {
      const events: any[] = [];
      service.target('pet')!.upload('p-1', new File(['x'], 'a.jpg', { type: 'image/jpeg' })).subscribe(e => events.push(e));
      const req = http.expectOne(`${environment.API_URL}/pets/p-1/image`);
      expect(req.request.method).toBe('POST');
      expect((req.request.body as FormData).get('file')).toEqual(jasmine.any(File));
      expect(req.request.reportProgress).toBeTrue();
      req.flush({});
      expect(events.some(e => e.type === HttpEventType.Response)).toBeTrue();
    });

    it('documents: loads the pet name and its documents, uploads to the documents endpoint', () => {
      const target = service.target('pet-document')!;
      expect(target.max).toBe(10);
      expect(target.itemNoun).toBe('document');
      let subject: any;
      target.load('p-1').subscribe(s => subject = s);
      http.expectOne(`${environment.API_URL}/pets/p-1`).flush({ name: 'Luna' });
      http.expectOne(`${environment.API_URL}/pets/p-1/documents`).flush([
        { id: 1, file_name: 'vet.pdf', file_type: 'application/pdf', file_url: '/api/documents/download/1?sig=a' },
        { id: 2, file_name: 'scan.jpg', file_type: 'image/jpeg', file_url: '/api/documents/download/2?sig=b' },
      ]);
      expect(subject).toEqual({
        name: 'Luna',
        photos: [
          { id: 1, name: 'vet.pdf', url: null },
          { id: 2, name: 'scan.jpg', url: `${environment.API_HOST}/api/documents/download/2?sig=b` },
        ],
      });

      target.upload('p-1', new File(['x'], 'a.jpg', { type: 'image/jpeg' })).subscribe();
      const req = http.expectOne({ method: 'POST', url: `${environment.API_URL}/pets/p-1/documents` });
      expect((req.request.body as FormData).get('file')).toEqual(jasmine.any(File));
      req.flush({});
    });
  });
});
