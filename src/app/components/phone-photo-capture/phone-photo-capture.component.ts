import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { PhotoCaptureService } from '../../services/photo-capture.service';
import { CaptureSubject, PhotoCaptureKind, PhotoCaptureTarget } from '../../models/photo-capture';
import { PhotoPrepError, preparePhoto } from '../../utils/prepare-photo';
import { scanName } from '../../utils/pet-documents';

type PageState = 'loading' | 'ready' | 'not-found' | 'error' | 'done';
type ItemStatus = 'queued' | 'preparing' | 'uploading' | 'done' | 'failed';

const IN_FLIGHT: ReadonlySet<ItemStatus> = new Set<ItemStatus>(['queued', 'preparing', 'uploading']);

/** Queued, being converted or uploading. */
export function isInFlight(item: CaptureItem): boolean {
  return IN_FLIGHT.has(item.status);
}

export interface CaptureItem {
  key: number;
  /** As picked; replaced by the converted file once prepared. */
  file: File;
  previewUrl: string;
  status: ItemStatus;
  /** 0–100 while uploading. */
  progress: number;
  error?: string;
  /** The browser can't show this file (HEIC outside Safari). */
  noPreview?: boolean;
  /** Retrying can't help (photo limit, a file this browser can't convert). */
  noRetry?: boolean;
  /** Set for a document shot with the camera: it's stored under a name made from this. */
  scannedAt?: Date;
}

/**
 * Phone page of "Upload from phone": `<base>/:id/photos/capture` (see photo-capture.ts).
 *
 * Opens the rear camera right away (browsers may block that without a tap, so a
 * big "Take photo" button is always there), uploads every photo to the record at
 * once, one at a time, with progress, and keeps going until Done or the limit.
 */
@Component({
  selector: 'app-phone-photo-capture',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './phone-photo-capture.component.html',
  styleUrls: ['./phone-photo-capture.component.css'],
})
export class PhonePhotoCaptureComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('cameraInput') cameraInput?: ElementRef<HTMLInputElement>;
  @ViewChild('libraryInput') libraryInput?: ElementRef<HTMLInputElement>;

  state: PageState = 'loading';
  target: PhotoCaptureTarget | null = null;
  subject: CaptureSubject | null = null;
  /** Photos picked on this page, newest first. */
  items: CaptureItem[] = [];
  notice = '';
  errorMessage = '';

  private id = '';
  private nextKey = 1;
  private uploadSub?: Subscription;
  private loadSub?: Subscription;
  private destroyed = false;
  /** Uploads finished when `subject` was last loaded. */
  private doneAtLoad = 0;

  constructor(private route: ActivatedRoute, private captures: PhotoCaptureService, private cdr: ChangeDetectorRef) {}

  get noun(): string {
    return this.target?.noun ?? 'record';
  }

  /** What one shot becomes: a photo, or a document (scanned page). */
  get itemNoun(): 'photo' | 'document' {
    return this.target?.itemNoun ?? 'photo';
  }

  get shootLabel(): string {
    if (this.isDocument) return this.items.length ? 'Scan another page' : 'Scan a page';
    return this.items.length ? 'Take another photo' : 'Take photo';
  }

  get limitText(): string {
    return this.isDocument ? 'Document limit reached' : 'Photo limit reached';
  }

  get isDocument(): boolean {
    return this.itemNoun === 'document';
  }

  get max(): number {
    return this.target?.max ?? 0;
  }

  /** Stored photos plus the ones on their way (uploads before the last load are in `subject` already). */
  get used(): number {
    const onTheWay = this.items.filter(isInFlight).length;
    return (this.subject?.photos.length ?? 0) + onTheWay + this.uploadedCount - this.doneAtLoad;
  }

  get remaining(): number {
    return Math.max(0, this.max - this.used);
  }

  get uploadedCount(): number {
    return this.items.filter(i => i.status === 'done').length;
  }

  get busy(): boolean {
    return this.items.some(isInFlight);
  }

  /** "Uploading 2 of 3…" while the queue runs. */
  get queueText(): string {
    if (!this.busy) return '';
    const batch = this.items.filter(i => i.key > this.batchStartKey && i.status !== 'failed');
    const done = batch.filter(i => i.status === 'done').length;
    return batch.length > 1 ? `Uploading ${Math.min(done + 1, batch.length)} of ${batch.length}…` : 'Uploading…';
  }

  /** Items with a key above this belong to the current batch (for "2 of 3"). */
  private batchStartKey = 0;

  ngOnInit(): void {
    const kind = this.route.snapshot.data['photoCaptureKind'] as PhotoCaptureKind;
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.target = this.captures.target(kind);
    if (!this.target || !this.id) {
      this.state = 'not-found';
      return;
    }
    this.load();
  }

  /** Right away, while the tap that opened the page may still count as a user gesture. */
  ngAfterViewInit(): void {
    if (this.state === 'loading' || this.state === 'ready') {
      try { this.cameraInput?.nativeElement.click(); } catch { /* blocked: the button is there */ }
    }
  }

  private load(after?: () => void): void {
    this.loadSub?.unsubscribe();
    this.loadSub = this.target!.load(this.id).subscribe({
      next: subject => {
        this.subject = subject;
        this.doneAtLoad = this.uploadedCount;
        if (this.state === 'loading') this.state = 'ready';
        after?.();
        this.startNextUpload();
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 404 || err.status === 403 || err.status === 422) {
          this.state = 'not-found';
        } else if (err.status !== 401) {  // 401: the interceptor sends the user to sign in
          this.state = 'error';
          this.errorMessage = err.status === 0
            ? 'No connection. Check your signal and try again.'
            : 'Could not load this page. Please try again.';
        }
        this.cdr.markForCheck();
      },
    });
  }

  retryLoad(): void {
    this.state = 'loading';
    this.load();
  }

  openCamera(): void {
    if (this.remaining > 0) this.cameraInput?.nativeElement.click();
  }

  openLibrary(): void {
    if (this.remaining > 0) this.libraryInput?.nativeElement.click();
  }

  onFiles(event: Event, fromCamera = false): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';  // the same photo can be picked again
    this.addFiles(files, fromCamera);
  }

  addFiles(files: File[], fromCamera = false): void {
    if (!files.length) return;
    if (this.state === 'done') this.state = 'ready';
    // While loading the limit isn't known yet: take them all, the server has the last word
    const room = this.subject ? this.remaining : files.length;
    const accepted = files.slice(0, room);
    const skipped = files.length - accepted.length;
    this.notice = skipped > 0
      ? `${skipped} ${skipped === 1 ? `${this.itemNoun} wasn't` : `${this.itemNoun}s weren't`} added: a ${this.noun} can have up to ${this.max} ${this.itemNoun}s.`
      : '';
    if (!this.busy) this.batchStartKey = this.nextKey - 1;
    for (const file of accepted) {
      this.items.unshift({
        key: this.nextKey++, file, previewUrl: URL.createObjectURL(file), status: 'queued', progress: 0,
        scannedAt: fromCamera && this.isDocument ? new Date() : undefined,
      });
    }
    this.startNextUpload();
  }

  retry(item: CaptureItem): void {
    if (item.noRetry || this.remaining === 0) return;
    item.status = 'queued';
    item.error = undefined;
    item.progress = 0;
    if (!this.items.some(i => i !== item && (i.status === 'preparing' || i.status === 'uploading'))) {
      this.batchStartKey = item.key - 1;
    }
    this.startNextUpload();
  }

  remove(item: CaptureItem): void {
    if (item.status !== 'failed') return;
    URL.revokeObjectURL(item.previewUrl);
    this.items = this.items.filter(i => i !== item);
  }

  finish(): void {
    if (this.busy) return;
    this.state = 'done';
  }

  takeMore(): void {
    this.state = 'ready';
    this.openCamera();
  }

  readonly isInFlight = isInFlight;

  trackByKey(_: number, item: CaptureItem): number {
    return item.key;
  }

  /** Starts the oldest queued photo if nothing is uploading. */
  private startNextUpload(): void {
    if (!this.subject || this.destroyed || this.state === 'not-found') return;
    if (this.items.some(i => i.status === 'preparing' || i.status === 'uploading')) return;
    const next = [...this.items].reverse().find(i => i.status === 'queued');
    if (next) this.upload(next);
  }

  private async upload(item: CaptureItem): Promise<void> {
    item.status = 'preparing';
    this.cdr.markForCheck();
    try {
      const prepared = await preparePhoto(item.file);
      if (prepared !== item.file) {
        URL.revokeObjectURL(item.previewUrl);
        item.file = prepared;
        item.previewUrl = URL.createObjectURL(prepared);  // HEIC previews don't render outside Safari
        item.noPreview = false;
      }
    } catch (err) {
      item.noRetry = true;
      this.fail(item, err instanceof PhotoPrepError ? err.message : 'Could not read this photo.');
      return;
    }
    if (this.destroyed || item.status !== 'preparing') return;
    item.status = 'uploading';
    this.cdr.markForCheck();
    const file = item.scannedAt
      ? new File([item.file], scanName(item.file, item.scannedAt), { type: item.file.type }) : item.file;
    this.uploadSub = this.target!.upload(this.id, file).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress) {
          item.progress = event.total ? Math.min(99, Math.round((event.loaded / event.total) * 100)) : item.progress;
          this.cdr.markForCheck();
        } else if (event.type === HttpEventType.Response) {
          item.status = 'done';
          item.progress = 100;
          this.cdr.markForCheck();
          this.startNextUpload();
        }
      },
      error: (err: HttpErrorResponse) => this.onUploadError(item, err),
    });
  }

  private onUploadError(item: CaptureItem, err: HttpErrorResponse): void {
    if (err.status === 401) {  // signed out: the interceptor takes over
      this.fail(item, 'You were signed out. Scan a new code on your computer.');
      return;
    }
    if (err.status === 404) {
      this.state = 'not-found';
      const message = `This ${this.noun} isn't in your account.`;
      this.items.filter(i => i === item || i.status === 'queued').forEach(i => this.fail(i, message, false));
      return;
    }
    const detail = typeof err.error?.detail === 'string' ? err.error.detail : '';
    if (err.status === 400 && /maximum/i.test(detail)) {
      item.noRetry = true;
      this.fail(item, `${this.limitText}: a ${this.noun} can have up to ${this.max} ${this.itemNoun}s.`, false);
      // Someone may have added photos elsewhere: recount, and drop what can't fit any more
      this.load(() => this.items.forEach(i => {
        if (i.status === 'queued') { i.status = 'failed'; i.noRetry = true; i.error = item.error; }
      }));
      return;
    }
    const message = err.status === 0 ? 'Upload failed: no connection. Check your signal and retry.'
      : err.status === 413 ? `This ${this.itemNoun} is too large to upload.`
      : detail || 'Upload failed. Please retry.';
    this.fail(item, message);
  }

  private fail(item: CaptureItem, message: string, next = true): void {
    item.status = 'failed';
    item.error = message;
    item.progress = 0;
    this.cdr.markForCheck();
    if (next) this.startNextUpload();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.uploadSub?.unsubscribe();
    this.loadSub?.unsubscribe();
    this.items.forEach(i => URL.revokeObjectURL(i.previewUrl));
  }
}
