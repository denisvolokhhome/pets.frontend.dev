import { TestBed } from '@angular/core/testing';
import { PhotoUploaderComponent } from './photo-uploader.component';

const img = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('PhotoUploaderComponent', () => {
  let c: PhotoUploaderComponent;
  let emitted: File[][];

  beforeEach(() => {
    c = new PhotoUploaderComponent();
    c.max = 3;
    emitted = [];
    c.filesChange.subscribe(f => emitted.push(f));
  });

  it('adds images up to the limit and reports what was skipped', () => {
    c.addFiles([img('a'), new File(['x'], 'doc.pdf', { type: 'application/pdf' }), img('b'), img('c'), img('d')]);
    expect(emitted.length).toBe(1);
    expect(c.files.map(f => f.name)).toEqual(['a', 'b', 'c']);
    expect(c.notice).toContain('not an image');
    expect(c.notice).toContain('limit is 3');
    expect(c.remaining).toBe(0);
  });

  it('removes, makes main and moves without mutating the input array', () => {
    const files = [img('a'), img('b'), img('c')];
    c.files = files;
    c.makeMain(2);
    expect(c.files.map(f => f.name)).toEqual(['c', 'a', 'b']);
    c.move(0, 1);
    expect(c.files.map(f => f.name)).toEqual(['a', 'c', 'b']);
    c.remove(1);
    expect(c.files.map(f => f.name)).toEqual(['a', 'b']);
    expect(files.map(f => f.name)).toEqual(['a', 'b', 'c']);
  });

  it('revokes preview URLs for files the parent drops', () => {
    const a = img('a');
    spyOn(URL, 'createObjectURL').and.returnValue('blob:a');
    const revoke = spyOn(URL, 'revokeObjectURL');
    c.files = [a];
    c.previewUrl(a);
    c.files = [];
    c.ngOnChanges({ files: {} as any });
    expect(revoke).toHaveBeenCalledWith('blob:a');
  });

  describe('rendered', () => {
    beforeEach(() => TestBed.configureTestingModule({ imports: [PhotoUploaderComponent] }));

    it('has a camera input with capture and a multi-select gallery input without it', () => {
      const f = TestBed.createComponent(PhotoUploaderComponent);
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      const camera = el.querySelector<HTMLInputElement>('input.pu-input--camera')!;
      const gallery = el.querySelector<HTMLInputElement>('input.pu-input--gallery')!;
      expect(camera.getAttribute('capture')).toBe('environment');
      expect(camera.multiple).toBeFalse();
      expect(camera.accept).toBe('image/*');
      expect(gallery.hasAttribute('capture')).toBeFalse();
      expect(gallery.multiple).toBeTrue();
    });

    it('opens the camera from "Take photo" and the library from "Gallery"', () => {
      const f = TestBed.createComponent(PhotoUploaderComponent);
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      const camClick = spyOn(f.componentInstance.cameraInput.nativeElement, 'click');
      const galClick = spyOn(f.componentInstance.galleryInput.nativeElement, 'click');
      const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.pu-drop--touch button'));
      buttons.find(b => b.textContent!.includes('Take photo'))!.click();
      buttons.find(b => b.textContent!.includes('Gallery'))!.click();
      expect(camClick).toHaveBeenCalledTimes(1);
      expect(galClick).toHaveBeenCalledTimes(1);
    });

    it('shows the first photo as the main one and hides add actions at the limit', () => {
      spyOn(URL, 'createObjectURL').and.returnValue('blob:x');
      const f = TestBed.createComponent(PhotoUploaderComponent);
      f.componentRef.setInput('max', 2);
      f.componentRef.setInput('files', [img('a'), img('b')]);
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      const thumbs = el.querySelectorAll('.pu-thumb');
      expect(thumbs.length).toBe(2);
      expect(thumbs[0].classList).toContain('pu-thumb--main');
      expect(el.querySelector('.pu-add')).toBeNull();
      expect(el.querySelector('.pu-actions--filled')).toBeNull();
      expect(el.querySelector('.pu-count')!.textContent).toContain('2/2');
    });
  });
});
