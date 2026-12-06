import {
  Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';

let nextId = 0;

/**
 * Multi-photo picker: a large main photo (the first file) above a strip of
 * the other photos, with remove, make-main and reorder.
 *
 * Two ways in, picked by CSS media queries (`hover: none` + `pointer: coarse`):
 * - touch devices: "Take photo" opens the rear camera directly
 *   (`capture="environment"`), "Gallery" opens the photo library (multiple);
 * - pointer devices: drag & drop anywhere on the uploader, or click to browse.
 *
 * Stateless about files: the parent owns the `File[]` and gets a new array
 * through `filesChange` on every change (`[(files)]` works). The component
 * only owns the blob preview URLs and revokes them when a file goes away.
 */
@Component({
  selector: 'app-photo-uploader',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './photo-uploader.component.html',
  styleUrls: ['./photo-uploader.component.css'],
})
export class PhotoUploaderComponent implements OnChanges, OnDestroy {
  @Input() files: File[] = [];
  @Output() filesChange = new EventEmitter<File[]>();

  @Input() max = 5;
  @Input() label = 'Photos';
  @Input() required = false;
  @Input() hint = 'The first photo is the main one. Drag to reorder.';

  /** Library / file browser (multiple). Used by desktop click and the "Gallery" action. */
  @ViewChild('galleryInput') galleryInput: ElementRef<HTMLInputElement>;
  /** Camera (single shot, rear camera). Used by the "Take photo" action on touch devices. */
  @ViewChild('cameraInput') cameraInput: ElementRef<HTMLInputElement>;

  readonly id = `photo-uploader-${nextId++}`;

  /** Whole-area highlight while files from the OS are dragged over it. */
  fileDragOver = false;
  /** Index of the thumbnail being dragged for reordering. */
  dragIndex: number | null = null;
  dropIndex: number | null = null;
  /** Inline notice (skipped files, limit reached). */
  notice = '';
  /** Screen-reader announcement. */
  announcement = '';

  private urls = new Map<File, string>();
  private dragDepth = 0;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['files']) {
      this.files = this.files ?? [];
      // Drop previews for files the parent removed (e.g. after a form reset).
      for (const [file, url] of this.urls) {
        if (!this.files.includes(file)) {
          URL.revokeObjectURL(url);
          this.urls.delete(file);
        }
      }
      if (this.files.length === 0) this.notice = '';
    }
  }

  ngOnDestroy(): void {
    this.urls.forEach(url => URL.revokeObjectURL(url));
    this.urls.clear();
  }

  get remaining(): number {
    return Math.max(0, this.max - this.files.length);
  }

  previewUrl(file: File): string {
    let url = this.urls.get(file);
    if (!url) {
      url = URL.createObjectURL(file);
      this.urls.set(file, url);
    }
    return url;
  }

  /** Opens the file browser / photo library. */
  openPicker(): void {
    if (this.remaining > 0) this.galleryInput?.nativeElement.click();
  }

  /** Opens the camera on phones (falls back to the picker where capture is unsupported). */
  openCamera(): void {
    if (this.remaining > 0) this.cameraInput?.nativeElement.click();
  }

  onInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(Array.from(input.files ?? []));
    input.value = ''; // allow picking the same file again after removing it
  }

  addFiles(incoming: File[]): void {
    const images = incoming.filter(f => f.type.startsWith('image/'));
    const notImages = incoming.length - images.length;
    const accepted = images.slice(0, this.remaining);
    const overLimit = images.length - accepted.length;

    const parts: string[] = [];
    if (notImages > 0) parts.push(`${notImages} file${notImages > 1 ? 's' : ''} skipped (not an image)`);
    if (overLimit > 0) parts.push(`${overLimit} skipped, the limit is ${this.max} photos`);
    this.notice = parts.join('. ');

    if (accepted.length === 0) return;
    this.emit([...this.files, ...accepted]);
    this.announce(`${accepted.length} photo${accepted.length > 1 ? 's' : ''} added. ${this.files.length} of ${this.max}.`);
  }

  remove(index: number): void {
    const next = this.files.filter((_, i) => i !== index);
    this.notice = '';
    this.emit(next);
    this.announce(`Photo ${index + 1} removed. ${next.length} of ${this.max}.`);
  }

  makeMain(index: number): void {
    this.move(index, 0);
    this.announce(`Photo ${index + 1} is now the main photo.`);
  }

  move(from: number, to: number): void {
    if (from === to || to < 0 || to >= this.files.length) return;
    const next = [...this.files];
    const [file] = next.splice(from, 1);
    next.splice(to, 0, file);
    this.emit(next);
  }

  /** Shift/Alt + arrow keys move the focused thumbnail. */
  onThumbKeydown(event: KeyboardEvent, index: number): void {
    if (!event.shiftKey && !event.altKey) return;
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1
      : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0;
    if (!delta) return;
    const to = index + delta;
    if (to < 0 || to >= this.files.length) return;
    event.preventDefault();
    this.move(index, to);
    this.announce(`Photo moved to position ${to + 1} of ${this.files.length}.`);
    // Keep focus on the moved thumbnail once it re-renders.
    setTimeout(() => {
      const host = (event.target as HTMLElement).closest('.pu');
      (host?.querySelectorAll<HTMLElement>('.pu-thumb')[to])?.focus();
    });
  }

  // ── Drag & drop ────────────────────────────────────────────────────────────

  private isFileDrag(e: DragEvent): boolean {
    return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
  }

  onAreaDragEnter(e: DragEvent): void {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    this.dragDepth++;
    this.fileDragOver = true;
  }

  onAreaDragOver(e: DragEvent): void {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = this.remaining > 0 ? 'copy' : 'none';
  }

  onAreaDragLeave(e: DragEvent): void {
    if (!this.isFileDrag(e)) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.fileDragOver = false;
  }

  onAreaDrop(e: DragEvent): void {
    if (!this.isFileDrag(e)) return;
    e.preventDefault();
    this.dragDepth = 0;
    this.fileDragOver = false;
    this.addFiles(Array.from(e.dataTransfer?.files ?? []));
  }

  onThumbDragStart(e: DragEvent, index: number): void {
    this.dragIndex = index;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(index));
    }
  }

  onThumbDragOver(e: DragEvent, index: number): void {
    if (this.dragIndex === null) return;
    e.preventDefault();
    this.dropIndex = index;
  }

  onThumbDrop(e: DragEvent, index: number): void {
    if (this.dragIndex === null) return;
    e.preventDefault();
    e.stopPropagation();
    const from = this.dragIndex;
    this.move(from, index);
    this.onThumbDragEnd();
    if (from !== index) this.announce(`Photo moved to position ${index + 1} of ${this.files.length}.`);
  }

  onThumbDragEnd(): void {
    this.dragIndex = null;
    this.dropIndex = null;
  }

  trackByFile = (_: number, file: File) => file;

  private emit(next: File[]): void {
    this.files = next;
    this.filesChange.emit(next);
  }

  private announce(text: string): void {
    this.announcement = '';
    setTimeout(() => (this.announcement = text));
  }
}
