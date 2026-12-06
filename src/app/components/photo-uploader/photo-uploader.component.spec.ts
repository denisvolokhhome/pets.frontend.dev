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

  describe('with stored photos (edit dialogs)', () => {
    const stored = [{ id: 1, url: 'u1' }, { id: 2, url: 'u2' }];
    let reorders: any[][];
    let removed: any[];

    beforeEach(() => {
      c.max = 5;
      c.existing = stored;
      reorders = [];
      removed = [];
      c.existingReorder.subscribe(o => reorders.push(o));
      c.existingRemove.subscribe(p => removed.push(p));
    });

    it('counts stored and new photos against the limit', () => {
      c.files = [img('a')];
      expect(c.total).toBe(3);
      expect(c.remaining).toBe(2);
      c.addFiles([img('b'), img('c'), img('d')]);
      expect(c.files.map(f => f.name)).toEqual(['a', 'b', 'c']);
      expect(c.notice).toContain('limit is 5');
    });

    it('asks the parent to reorder and delete stored photos instead of changing them', () => {
      c.makeMain(1);
      expect(reorders).toEqual([[stored[1], stored[0]]]);
      expect(c.existing).toBe(stored);
      c.remove(0);
      expect(removed).toEqual([stored[0]]);
      expect(emitted.length).toBe(0);
    });

    it('keeps new files after stored ones: no cross moves, no new main photo', () => {
      c.files = [img('a'), img('b')];
      expect(c.canMakeMain(2)).toBeFalse();
      expect(c.canMove(1, 2)).toBeFalse();
      c.move(3, 2);
      expect(c.files.map(f => f.name)).toEqual(['b', 'a']);
      c.remove(2);
      expect(c.files.map(f => f.name)).toEqual(['a']);
      expect(reorders.length).toBe(0);
    });

    it('blocks stored-photo actions while busy and for legacy photos without an id', () => {
      c.existingBusy = true;
      c.makeMain(1);
      c.remove(1);
      expect(reorders.length).toBe(0);
      expect(removed.length).toBe(0);
      c.existingBusy = false;
      c.existing = [{ id: null, url: 'legacy' }];
      c.remove(0);
      expect(removed.length).toBe(0);
    });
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
