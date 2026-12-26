import {
  ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, Input, NgZone, OnChanges, OnDestroy, Output,
  SimpleChanges, ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { PhoneQrDialogComponent } from '../phone-qr-dialog/phone-qr-dialog.component';
import { PhotoCaptureKind, photoCapturePath } from '../../models/photo-capture';

/** How often the form is asked to reload its stored photos while waiting. */
export const PHONE_PHOTO_POLL_MS = 3_000;
/** Stop waiting after this long without a new photo. */
export const PHONE_PHOTO_IDLE_MS = 10 * 60_000;

interface PhoneCopy {
  button: string;
  heading: string;
  one: string;
  many: string;
  used: string;
  already: string;
}

const PHOTOS: PhoneCopy = {
  button: 'Upload from phone',
  heading: 'Add photos from your phone',
  one: 'photo', many: 'photos',
  used: 'Take photos on your phone — they appear here as they upload.',
  already: 'Your phone opened the camera. Photos you take appear here as they upload.',
};

const DOCUMENTS: PhoneCopy = {
  button: 'Scan with phone',
  heading: 'Scan with your phone',
  one: 'document', many: 'documents',
  used: 'Take a photo of each page — the pages appear here as they upload.',
  already: 'Your phone opened the camera. Pages you photograph appear here as they upload.',
};

const COPY: Record<PhotoCaptureKind, PhoneCopy> = { 'pet': PHOTOS, 'pet-document': DOCUMENTS };

/**
 * "Upload from phone" (photos) or "Scan with phone" (documents) for a form.
 *
 * Opens a QR code that signs the phone in on the record's camera page
 * (photoCapturePath). From then on it waits: every few seconds it emits
 * `refresh`, and the form reloads its stored photos and passes their ids back
 * through `storedIds`. It counts the new ones, and stops when the limit is
 * reached, after 10 idle minutes, on Stop, or when it's destroyed.
 *
 * The phone needs a saved record. In a form for a new one (no `targetId` yet) a
 * click emits `saveFirst`; the form saves, passes the id and calls open().
 *
 * Pointer devices only: on a phone you can take photos in the form itself.
 */
@Component({
  selector: 'app-phone-photo-button',
  standalone: true,
  imports: [CommonModule, PhoneQrDialogComponent],
  templateUrl: './phone-photo-button.component.html',
  styleUrls: ['./phone-photo-button.component.css'],
})
export class PhonePhotoButtonComponent implements OnChanges, OnDestroy {
  @Input() kind: PhotoCaptureKind = 'pet';
  @Input() targetId: string | number;
  /** Record name for the dialog copy ("the camera opens for Luna"). */
  @Input() subjectName = '';
  /** Ids of the photos (or documents) stored on the server now. */
  @Input() storedIds: (string | number)[] = [];
  /** Photos the record may still get: the limit minus photos picked in the form but not saved yet. */
  @Input() max = 5;
  /** Disables the button while the form saves. */
  @Input() busy = false;
  /** Why the record can't be saved yet, next to the button. */
  @Input() problem = '';
  /** Time to reload the stored photos (and pass the new ids back). */
  @Output() refresh = new EventEmitter<void>();

  /** Clicked, but the record isn't saved yet. */
  @Output() saveFirst = new EventEmitter<void>();

  @ViewChild('trigger') trigger?: ElementRef<HTMLButtonElement>;

  dialogOpen = false;
  waiting = false;
  /** Shown in place of the button once the limit is reached while waiting. */
  limitReached = false;
  /** Waiting ended after idle minutes: say so, so photos taken later aren't expected here. */
  idleStopped = false;

  private startIds = new Set<string | number>();
  private lastChange = 0;
  private timer?: ReturnType<typeof setInterval>;

  constructor(private cdr: ChangeDetectorRef, private zone: NgZone) {}

  get copy(): PhoneCopy {
    return COPY[this.kind];
  }

  get hasTarget(): boolean {
    return this.targetId !== undefined && this.targetId !== null && this.targetId !== '';
  }

  get targetPath(): string {
    return photoCapturePath(this.kind, this.targetId);
  }

  get remaining(): number {
    return Math.max(0, this.max - (this.storedIds?.length ?? 0));
  }

  /** Photos that arrived since waiting started. */
  get received(): number {
    return (this.storedIds ?? []).filter(id => !this.startIds.has(id)).length;
  }

  get continueText(): string {
    return `the camera opens for ${this.subjectName || 'this record'}`;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['targetId'] && !changes['targetId'].firstChange) {
      // Another record in the same (reused) form
      this.stop();
      this.dialogOpen = false;
      this.limitReached = false;
      this.idleStopped = false;
    }
    const countChanged = !!(changes['storedIds'] || changes['max']);
    if (countChanged && this.waiting) {
      this.lastChange = Date.now();
      if (this.remaining === 0) {
        this.stop();
        this.limitReached = true;
      }
    }
    if (countChanged && this.remaining > 0) this.limitReached = false;
  }

  onClick(): void {
    if (this.hasTarget) this.open();
    else this.saveFirst.emit();
  }

  open(): void {
    if (this.remaining === 0 || !this.hasTarget) return;
    this.dialogOpen = true;
    this.limitReached = false;
    this.start();
  }

  onDialogClosed(): void {
    this.dialogOpen = false;
    setTimeout(() => this.trigger?.nativeElement.focus());
  }

  /** Starts waiting (also while the QR is open: an already signed-in phone may be quick). */
  start(): void {
    if (this.waiting) return;
    this.waiting = true;
    this.idleStopped = false;
    this.startIds = new Set(this.storedIds ?? []);
    this.lastChange = Date.now();
    this.timer = setInterval(() => this.zone.run(() => this.onTick()), PHONE_PHOTO_POLL_MS);
  }

  /** The form itself uploaded this one while waiting: it didn't come from the phone. */
  exclude(id: string | number): void {
    this.startIds.add(id);
  }

  stop(): void {
    this.waiting = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private onTick(): void {
    if (!this.waiting || document.hidden) return;
    if (Date.now() - this.lastChange > PHONE_PHOTO_IDLE_MS && !this.dialogOpen) {
      this.stop();
      this.idleStopped = true;
      this.cdr.markForCheck();
      return;
    }
    this.refresh.emit();
  }

  /** Back to the tab: catch up right away. */
  @HostListener('document:visibilitychange')
  onVisibility(): void {
    if (this.waiting && !document.hidden) this.refresh.emit();
  }

  ngOnDestroy(): void {
    this.stop();
  }
}
