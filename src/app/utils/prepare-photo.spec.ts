import { fitWithin, isHeic, jpegName, needsReencode, preparePhoto, PhotoPrepError, REENCODE_OVER_BYTES } from './prepare-photo';

const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });

describe('prepare-photo', () => {
  it('spots HEIC/HEIF by type or by name', () => {
    expect(isHeic({ type: 'image/heic', name: 'a' })).toBeTrue();
    expect(isHeic({ type: 'image/heif-sequence', name: 'a' })).toBeTrue();
    expect(isHeic({ type: '', name: 'IMG_1.HEIC' })).toBeTrue();
    expect(isHeic({ type: 'image/jpeg', name: 'a.jpg' })).toBeFalse();
  });

  it('re-encodes HEIC, unknown types and big files only', () => {
    expect(needsReencode({ type: 'image/jpeg', name: 'a.jpg', size: 1000 })).toBeFalse();
    expect(needsReencode({ type: 'image/png', name: 'a.png', size: REENCODE_OVER_BYTES + 1 })).toBeTrue();
    expect(needsReencode({ type: 'image/heic', name: 'a.heic', size: 10 })).toBeTrue();
    expect(needsReencode({ type: '', name: 'a', size: 10 })).toBeTrue();
  });

  it('fits within the max side without scaling up', () => {
    expect(fitWithin(4032, 3024, 2560)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(3024, 4032, 2560)).toEqual({ width: 1920, height: 2560 });
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
  });

  it('names converted files .jpg', () => {
    expect(jpegName('IMG_0001.HEIC')).toBe('IMG_0001.jpg');
    expect(jpegName('')).toBe('photo.jpg');
  });

  it('passes small JPEGs through untouched', async () => {
    const f = file('a.jpg', 'image/jpeg');
    expect(await preparePhoto(f)).toBe(f);
  });

  it('explains a HEIC file the browser cannot decode', async () => {
    await expectAsync(preparePhoto(file('IMG.HEIC', 'image/heic'))).toBeRejectedWith(jasmine.any(PhotoPrepError));
  });

  it('rejects a non-image', async () => {
    await expectAsync(preparePhoto(file('a.pdf', 'application/pdf'))).toBeRejectedWithError(PhotoPrepError, /isn't a photo/);
  });
});
