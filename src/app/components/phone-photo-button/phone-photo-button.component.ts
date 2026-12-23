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

/**
 * "Upload from phone" for a photo form of a saved record.
 *
 * Opens a QR code that signs the phone in on the record's camera page
 * (photoCapturePath). From then on it waits: every few seconds it emits
 * `refresh`, and the form reloads its stored photos and passes their ids back
 * through `photoIds`. It counts the new ones, and stops when the limit is
 * reached, after 10 idle minutes, on Stop, or when it's destroyed.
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
  /** Ids of the photos stored on the server now. */
  @Input() photoIds: (string | number)[] = [];
  /** Photos the record may still get: the limit minus photos picked in the form but not saved yet. */
  @Input() max = 5;
  /** Time to reload the stored photos (and pass the new ids back). */
  @Output() refresh = new EventEmitter<void>();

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

  get targetPath(): string {
    return photoCapturePath(this.kind, this.targetId);
  }

  get remaining(): number {
    return Math.max(0, this.max - (this.photoIds?.length ?? 0));
  }

  /** Photos that arrived since waiting started. */
  get received(): number {
    return (this.photoIds ?? []).filter(id => !this.startIds.has(id)).length;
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
    const countChanged = !!(changes['photoIds'] || changes['max']);
    if (countChanged && this.waiting) {
      this.lastChange = Date.now();
      if (this.remaining === 0) {
        this.stop();
        this.limitReached = true;
      }
    }
    if (countChanged && this.remaining > 0) this.limitReached = false;
  }

  open(): void {
    if (this.remaining === 0 || this.targetId === undefined || this.targetId === null) return;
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
    this.startIds = new Set(this.photoIds ?? []);
    this.lastChange = Date.now();
    this.timer = setInterval(() => this.zone.run(() => this.onTick()), PHONE_PHOTO_POLL_MS);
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
