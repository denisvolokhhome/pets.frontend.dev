import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PetDocument } from '../../models/pet-document';
import { PetDocumentPickerComponent } from './pet-document-picker.component';

const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' });
const stored = (id: number): PetDocument =>
  ({ id, file_name: `d${id}.pdf`, file_type: 'application/pdf', file_size: 1, file_url: `/api/documents/download/${id}`, created_at: '' });

describe('PetDocumentPickerComponent', () => {
  let fixture: ComponentFixture<PetDocumentPickerComponent>;
  let c: PetDocumentPickerComponent;
  let emitted: File[][];

  beforeEach(() => {
    fixture = TestBed.createComponent(PetDocumentPickerComponent);
    c = fixture.componentInstance;
    emitted = [];
    c.filesChange.subscribe(files => emitted.push(files));
  });

  it('adds valid files and says why the others were skipped', async () => {
    await c.addFiles([pdf('a.pdf'), new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    expect(emitted.length).toBe(1);
    expect(emitted[0].map(f => f.name)).toEqual(['a.pdf']);
    expect(c.notice).toContain('notes.txt: Only PDF and image files are allowed.');
  });

  it('counts stored documents against the limit', async () => {
    c.stored = Array.from({ length: 9 }, (_, i) => stored(i + 1));
    await c.addFiles([pdf('a.pdf'), pdf('b.pdf')]);
    expect(emitted[0].length).toBe(1);
    expect(c.remaining).toBe(0);
    expect(c.notice).toContain('1 skipped, the limit is 10 documents.');
  });

  it('gives camera shots a readable name', async () => {
    await c.addFiles([new File(['x'], 'image.jpg', { type: 'image/jpeg' })], true);
    expect(emitted[0][0].name).toMatch(/^Scan \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.jpg$/);
  });

  it('shows previews, removes a picked file and asks the parent to delete a stored one', () => {
    const file = new File(['x'], 'page.jpg', { type: 'image/jpeg' });
    fixture.componentRef.setInput('stored', [stored(1)]);
    fixture.componentRef.setInput('files', [file]);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.pdp-count')!.textContent).toBe('2/10');
    expect(el.querySelectorAll('.pdp-page img').length).toBe(1);
    const asked: number[] = [];
    c.storedRemove.subscribe(d => asked.push(d.id));
    el.querySelector<HTMLButtonElement>('[aria-label="Delete d1.pdf"]')!.click();
    el.querySelector<HTMLButtonElement>('[aria-label="Remove page.jpg"]')!.click();
    expect(asked).toEqual([1]);
    expect(emitted).toEqual([[]]);
  });

  it('the camera input opens the rear camera', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.pdp-input--camera').getAttribute('capture')).toBe('environment');
  });

  it('reports while it converts, and drops the result when the form was closed meanwhile', async () => {
    const states: boolean[] = [];
    c.preparing.subscribe(v => states.push(v));
    const adding = c.addFiles([pdf('a.pdf')]);
    expect(states).toEqual([true]);
    c.cancel();
    await adding;
    expect(states).toEqual([true, false]);
    expect(emitted).toEqual([]);
  });

  it('keeps reporting until every batch picked in parallel is converted', async () => {
    const states: boolean[] = [];
    c.preparing.subscribe(v => states.push(v));
    const slow = c.addFiles([pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf')]);
    await c.addFiles([pdf('d.pdf')]);
    expect(states).not.toContain(false);
    await slow;
    expect(states.at(-1)).toBeFalse();
    expect(c.files.length).toBe(4);
  });

  it('takes nothing while disabled', async () => {
    c.disabled = true;
    await c.addFiles([pdf('a.pdf')]);
    expect(emitted).toEqual([]);
  });
});
