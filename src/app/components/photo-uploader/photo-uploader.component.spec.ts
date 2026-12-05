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
});
