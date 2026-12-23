import {
  AfterViewInit, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, Input, NgZone, OnDestroy,
  OnInit, Output, ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import * as QRCode from 'qrcode';
import { MobileSigninService } from '../../services/mobile-signin.service';
import { MobileSigninCode, MobileSigninStatus } from '../../models/mobile-signin';

type PopupState = 'loading' | 'ready' | 'used' | 'already' | 'error';

/** Reuse the code on screen when coming back to the tab if it still has this long to live. */
const REUSE_IF_LEFT_MS = 20_000;
const POLL_MS = 2_000;
const AUTO_CLOSE_MS = 2_500;

/**
 * QR code that signs the phone in as this user and opens `targetPath` there
 * (the instant mobile switch). Render it with *ngIf while it should be open.
 *
 * A fresh code every 2 minutes while it's open and the tab is visible; it polls
 * the code's status, shows a confirmation once the phone is signed in, emits
 * `connected` and then closes itself (`closed`).
 *
 * The overlay is moved to <body> so a dialog opened from inside a modal isn't
 * clipped by it, and Escape closes only this dialog, not the modal under it.
 */
@Component({
  selector: 'app-phone-qr-dialog',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './phone-qr-dialog.component.html',
  styleUrls: ['./phone-qr-dialog.component.css'],
})
export class PhoneQrDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() heading = 'Continue on your phone';
  /** App path the phone opens once signed in. The backend only accepts same-site paths. */
  @Input() targetPath = '/dashboard';
  /** Third step, after "Tap Continue — " */
  @Input() continueText = "you'll be signed in on this page";
  @Input() usedTitle = 'Signed in on your phone';
  @Input() usedText = 'You can keep working here too.';
  @Input() alreadyText = 'Your phone was already using this account, so it just opened the page.';
  /** The phone signed in (or already was) and opened the page. */
  @Output() connected = new EventEmitter<'used' | 'already'>();
  @Output() closed = new EventEmitter<void>();

  @ViewChild('dialogTitle') dialogTitle?: ElementRef<HTMLElement>;

  state: PopupState = 'loading';
  qrDataUrl: string | null = null;
  secondsLeft = 0;
  errorMessage = '';

  private code: MobileSigninCode | null = null;
  private expiresAt = 0;
  private open = true;
  /** Bumped on every generate/stop so late async results from an older request are ignored. */
  private generation = 0;
  private tick?: ReturnType<typeof setInterval>;
  private poll?: ReturnType<typeof setInterval>;
  private closeTimer?: ReturnType<typeof setTimeout>;
  private createSub?: Subscription;
  private pollSub?: Subscription;

  constructor(private service: MobileSigninService, private host: ElementRef<HTMLElement>,
              private cdr: ChangeDetectorRef, private zone: NgZone) {}

  get countdown(): string {
    const s = Math.max(0, this.secondsLeft);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** True while it's fine to create codes: open, tab visible, not finished. */
  private get active(): boolean {
    return this.open && !document.hidden && this.state !== 'used' && this.state !== 'already';
  }

  ngOnInit(): void {
    this.resumeOrGenerate();
  }

  ngAfterViewInit(): void {
    document.body.appendChild(this.host.nativeElement);
    setTimeout(() => this.dialogTitle?.nativeElement.focus());
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.stopCodeTimers();
    this.clearCloseTimer();
    this.code = null;
    this.qrDataUrl = null;
    this.closed.emit();
  }

  /** Escape inside the dialog: close it and keep the key from the modal underneath. */
  onDialogEscape(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.close();
  }

  /** Escape with focus outside the dialog. */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    if (!event.defaultPrevented) this.close();
  }

  /** No codes are created while nobody can see them. */
  @HostListener('document:visibilitychange')
  onVisibility(): void {
    if (!this.open || this.state === 'used' || this.state === 'already') return;  // success screen keeps its auto-close
    if (document.hidden) {
      this.stopCodeTimers();
    } else {
      this.resumeOrGenerate();
    }
  }

  generate(): void {
    this.stopCodeTimers();
    const generation = this.generation;
    this.code = null;
    this.state = 'loading';
    this.errorMessage = '';
    this.createSub = this.service.createCode(this.targetPath || '/dashboard').subscribe({
      next: async code => {
        let dataUrl: string;
        try {
          dataUrl = await QRCode.toDataURL(code.url, { errorCorrectionLevel: 'M', margin: 1, width: 232 });
        } catch {
          if (generation === this.generation) this.fail('Could not draw the QR code. Please try again.');
          return;
        }
        // Closed, tab hidden or a newer code requested meanwhile
        if (generation !== this.generation || !this.active) return;
        this.code = code;
        this.expiresAt = Date.now() + code.expires_in * 1000;
        this.qrDataUrl = dataUrl;
        this.state = 'ready';
        this.startCodeTimers();
        this.cdr.markForCheck();
      },
      error: err => {
        if (generation === this.generation) this.fail(err?.error?.detail || 'Could not create a code. Please try again.');
      },
    });
  }

  /** Coming back: keep showing the current code if it still has time left, else make a new one. */
  private resumeOrGenerate(): void {
    if (this.code && this.qrDataUrl && this.expiresAt - Date.now() > REUSE_IF_LEFT_MS) {
      this.stopCodeTimers();
      this.state = 'ready';
      this.startCodeTimers();
      this.checkStatus();
      this.cdr.markForCheck();
    } else {
      this.generate();
    }
  }

  private startCodeTimers(): void {
    this.secondsLeft = Math.ceil((this.expiresAt - Date.now()) / 1000);
    this.tick = setInterval(() => this.zone.run(() => {
      this.secondsLeft = Math.ceil((this.expiresAt - Date.now()) / 1000);
      if (this.secondsLeft <= 0 && this.active) this.generate();  // fresh code, no click needed
      this.cdr.markForCheck();
    }), 1000);
    this.poll = setInterval(() => this.checkStatus(), POLL_MS);
  }

  private checkStatus(): void {
    if (!this.code || (this.pollSub && !this.pollSub.closed)) return;
    const id = this.code.id;
    this.pollSub = this.service.status(id).subscribe({
      next: ({ status }) => this.onStatus(id, status),
      error: () => { /* transient; try again on the next tick */ },
    });
  }

  private onStatus(id: string, status: MobileSigninStatus): void {
    if (!this.open || !this.code || this.code.id !== id) return;
    if (status === 'used' || status === 'already_signed_in') {
      this.stopCodeTimers();
      this.state = status === 'used' ? 'used' : 'already';
      this.connected.emit(this.state);
      this.cdr.markForCheck();
      this.clearCloseTimer();
      this.closeTimer = setTimeout(() => this.zone.run(() => this.close()), AUTO_CLOSE_MS);
    } else if (status === 'expired' && this.active) {
      this.generate();
    }
  }

  private fail(message: string): void {
    this.stopCodeTimers();
    this.state = 'error';
    this.errorMessage = message;
    this.cdr.markForCheck();
  }

  /** Stops code creation, countdown and polling, and invalidates in-flight results. */
  private stopCodeTimers(): void {
    this.generation++;
    if (this.tick) clearInterval(this.tick);
    if (this.poll) clearInterval(this.poll);
    this.tick = this.poll = undefined;
    this.createSub?.unsubscribe();
    this.pollSub?.unsubscribe();
  }

  private clearCloseTimer(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = undefined;
  }

  ngOnDestroy(): void {
    this.open = false;
    this.stopCodeTimers();
    this.clearCloseTimer();
    this.host.nativeElement.remove();
  }
}
