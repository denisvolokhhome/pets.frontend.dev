import { ChangeDetectorRef } from '@angular/core';
import { HttpErrorResponse, HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { CaptureSubject, PhotoCaptureTarget } from '../../models/photo-capture';
import { PhotoCaptureService } from '../../services/photo-capture.service';
import { PhonePhotoCaptureComponent } from './phone-photo-capture.component';

const jpg = (name = 'a.jpg') => new File(['x'], name, { type: 'image/jpeg' });
const flush = () => new Promise(r => setTimeout(r));

describe('PhonePhotoCaptureComponent', () => {
  let c: PhonePhotoCaptureComponent;
  let uploads: Subject<HttpEvent<unknown>>[];
  let subject: CaptureSubject;
  let load: jasmine.Spy;

  let uploadedNames: string[];
  function create(kind = 'pet', item: 'photo' | 'document' = 'photo') {
    uploadedNames = [];
    const target: PhotoCaptureTarget = {
      max: 5, noun: 'pet', itemNoun: item, backPath: '/pets',
      load: (load = jasmine.createSpy('load').and.callFake(() => of(structuredClone(subject)))),
      upload: (_id, file) => { uploadedNames.push(file.name); const s = new Subject<HttpEvent<unknown>>(); uploads.push(s); return s; },
    };
    const route = { snapshot: { data: { photoCaptureKind: kind }, paramMap: convertToParamMap({ id: 'p-1' }) } } as unknown as ActivatedRoute;
    const service = { target: (k: string) => (k === 'pet' ? target : null) } as unknown as PhotoCaptureService;
    c = new PhonePhotoCaptureComponent(route, service, { markForCheck() {} } as ChangeDetectorRef);
    c.ngOnInit();
  }

  const succeed = (i: number) => {
    uploads[i].next({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 } as HttpEvent<unknown>);
    uploads[i].next(new HttpResponse({ status: 200, body: {} }));
  };

  beforeEach(() => {
    uploads = [];
    subject = { name: 'Luna', photos: [{ id: 1, url: 'u1' }] };
  });

  afterEach(() => c.ngOnDestroy());

  it('loads the record and counts its photos', () => {
    create();
    expect(c.state).toBe('ready');
    expect(c.used).toBe(1);
    expect(c.remaining).toBe(4);
  });

  it('an unknown kind is not found', () => {
    create('nope');
    expect(c.state).toBe('not-found');
  });

  it('uploads photos one at a time, with progress, newest first on screen', async () => {
    create();
    c.addFiles([jpg('1.jpg'), jpg('2.jpg')]);
    await flush();
    expect(uploads.length).toBe(1);
    expect(c.items.map(i => i.file.name)).toEqual(['2.jpg', '1.jpg']);
    expect(c.queueText).toBe('Uploading 1 of 2…');
    uploads[0].next({ type: HttpEventType.UploadProgress, loaded: 30, total: 100 } as HttpEvent<unknown>);
    expect(c.items[1].progress).toBe(30);
    uploads[0].next(new HttpResponse({ status: 200, body: {} }));
    await flush();
    expect(uploads.length).toBe(2);
    expect(c.queueText).toBe('Uploading 2 of 2…');
    succeed(1);
    expect(c.busy).toBeFalse();
    expect(c.uploadedCount).toBe(2);
    expect(c.used).toBe(3);
    c.finish();
    expect(c.state).toBe('done');
  });

  it('takes only what fits under the limit', async () => {
    subject.photos = [1, 2, 3, 4].map(id => ({ id, url: `u${id}` }));
    create();
    c.addFiles([jpg('1.jpg'), jpg('2.jpg'), jpg('3.jpg')]);
    expect(c.items.length).toBe(1);
    expect(c.notice).toContain("2 photos weren't added");
    expect(c.remaining).toBe(0);
  });

  it('a limit answer from the server is final and recounts', async () => {
    create();
    c.addFiles([jpg()]);
    await flush();
    subject.photos = [1, 2, 3, 4, 5].map(id => ({ id, url: `u${id}` }));
    uploads[0].error(new HttpErrorResponse({ status: 400, error: { detail: 'Maximum of 5 images per pet allowed' } }));
    expect(c.items[0].status).toBe('failed');
    expect(c.items[0].noRetry).toBeTrue();
    expect(load).toHaveBeenCalledTimes(2);
    expect(c.remaining).toBe(0);
  });

  it('a failed upload can be retried and removed', async () => {
    create();
    c.addFiles([jpg()]);
    await flush();
    uploads[0].error(new HttpErrorResponse({ status: 0 }));
    expect(c.items[0].error).toContain('no connection');
    expect(c.used).toBe(1);
    c.retry(c.items[0]);
    await flush();
    succeed(1);
    expect(c.items[0].status).toBe('done');

    c.addFiles([jpg('b.jpg')]);
    await flush();
    uploads[2].error(new HttpErrorResponse({ status: 500, error: { detail: 'Boom' } }));
    expect(c.items[0].error).toBe('Boom');
    c.remove(c.items[0]);
    expect(c.items.length).toBe(1);
  });

  it('a pet of another account shows not-found', () => {
    subject = null as any;
    const route = { snapshot: { data: { photoCaptureKind: 'pet' }, paramMap: convertToParamMap({ id: 'p-9' }) } } as unknown as ActivatedRoute;
    const target = { max: 5, noun: 'pet', itemNoun: 'photo' as const, backPath: '/pets', load: () => throwError(() => new HttpErrorResponse({ status: 404 })), upload: () => of() };
    c = new PhonePhotoCaptureComponent(route, { target: () => target } as any, { markForCheck() {} } as ChangeDetectorRef);
    c.ngOnInit();
    expect(c.state).toBe('not-found');
  });

  it('a HEIC file this browser cannot convert fails with an explanation, no retry', async () => {
    create();
    c.addFiles([new File(['nope'], 'IMG.HEIC', { type: 'image/heic' })]);
    await new Promise(r => setTimeout(r, 300));
    expect(c.items[0].status).toBe('failed');
    expect(c.items[0].error).toContain('HEIC');
    expect(c.items[0].noRetry).toBeTrue();
    expect(uploads.length).toBe(0);
  });

  it('documents: camera shots get their own names, picked files keep theirs', async () => {
    create('pet', 'document');
    expect(c.shootLabel).toBe('Scan a page');
    c.addFiles([jpg('image.jpg')], true);
    await flush();
    succeed(0);
    c.addFiles([jpg('passport.jpg')]);
    await flush();
    expect(uploadedNames[0]).toMatch(/^Scan .*\.jpg$/);
    expect(uploadedNames[1]).toBe('passport.jpg');
    expect(c.shootLabel).toBe('Scan another page');
  });

  it('documents: messages talk about documents', () => {
    subject.photos = [1, 2, 3, 4].map(id => ({ id, url: '' }));
    create('pet', 'document');
    c.addFiles([jpg('1.jpg'), jpg('2.jpg')]);
    expect(c.notice).toBe("1 document wasn't added: a pet can have up to 5 documents.");
  });
});
