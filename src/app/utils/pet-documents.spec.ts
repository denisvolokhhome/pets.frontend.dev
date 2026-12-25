import { documentProblem, MAX_DOCUMENT_BYTES, prepareDocument, scanName } from './pet-documents';

describe('pet documents', () => {
  it('takes what the backend takes: PDF and JPEG, PNG, GIF, WebP up to 10 MB', () => {
    for (const type of ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/webp']) {
      expect(documentProblem({ type, size: MAX_DOCUMENT_BYTES })).toBeNull();
    }
    expect(documentProblem({ type: 'text/plain', size: 1 })).toContain('Only PDF and image');
    expect(documentProblem({ type: 'application/pdf', size: MAX_DOCUMENT_BYTES + 1 })).toContain('under 10MB');
  });

  it('names scans by time, with the extension of the stored type', () => {
    const at = new Date(2026, 11, 5, 9, 7, 3);
    expect(scanName({ type: 'image/jpeg' }, at)).toBe('Scan 2026-12-05 09.07.03.jpg');
    expect(scanName({ type: 'image/png' }, at)).toBe('Scan 2026-12-05 09.07.03.png');
  });

  it('leaves usable files alone and explains the others', async () => {
    const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    expect(await prepareDocument(pdf)).toBe(pdf);
    await expectAsync(prepareDocument(new File(['x'], 'a.txt', { type: 'text/plain' }))).toBeRejectedWithError(/Only PDF/);
    await expectAsync(prepareDocument(new File(['x'], 'a.heic', { type: 'image/heic' }))).toBeRejectedWithError(/HEIC/);
  });
});
