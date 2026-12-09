import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnDestroy,
  Output,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { environment } from 'src/environments/environment';
import { loadTurnstile, TurnstileApi } from './turnstile-loader';

export type TurnstileStatus = 'idle' | 'loading' | 'challenge' | 'verified' | 'error';

/**
 * Cloudflare Turnstile check for the public auth forms.
 *
 * Renders nothing (and reports `ready`) while environment.enableTurnstile is
 * off. When on, it loads the Turnstile script once, renders the widget
 * explicitly and keeps one fresh token. The widget uses
 * `appearance: interaction-only`, so most visitors only see a one-line status
 * until the token arrives; the checkbox shows up only when Cloudflare needs it.
 *
 * Tokens are single use. Forms call `consume()` when they submit: it returns
 * the token and starts a new check for the next attempt.
 */
@Component({
  selector: 'app-turnstile',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './turnstile.component.html',
  styleUrls: ['./turnstile.component.css'],
})
export class TurnstileComponent implements AfterViewInit, OnDestroy {
  /** Action name reported to Cloudflare analytics (a-z, 0-9, - and _). */
  @Input() action?: string;
  /** The app has a light theme only; pass 'auto' to follow the OS. */
  @Input() theme: 'light' | 'dark' | 'auto' = 'light';

  /** Emits the token when a check passes, and null when it is spent or expires. */
  @Output() tokenChange = new EventEmitter<string | null>();

  @ViewChild('host') hostRef?: ElementRef<HTMLElement>;

  readonly enabled = !!(environment.enableTurnstile && environment.turnstileSiteKey);
  token: string | null = null;
  status: TurnstileStatus = 'idle';

  private api: TurnstileApi | null = null;
  private widgetId: string | null = null;
  private destroyed = false;
  private waiters: Array<(token: string | null) => void> = [];

  constructor(private zone: NgZone, private cdr: ChangeDetectorRef) {}

  /** True when the form may submit: the check is off, or a token is ready. */
  get ready(): boolean {
    return !this.enabled || !!this.token;
  }

  ngAfterViewInit(): void {
    if (this.enabled) this.load();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.api && this.widgetId) {
      try { this.api.remove(this.widgetId); } catch { /* widget already gone */ }
    }
    this.flushWaiters(null);
  }

  /**
   * Returns the current token for a request and starts a fresh check, since
   * Cloudflare accepts each token once. Returns null when the check is off.
   */
  consume(): string | null {
    if (!this.enabled) return null;
    const token = this.token;
    this.reset();
    return token;
  }

  /** Resolves with the next token (immediately with null when the check is off). */
  nextToken(): Promise<string | null> {
    if (!this.enabled) return Promise.resolve(null);
    if (this.token) return Promise.resolve(this.token);
    return new Promise(resolve => this.waiters.push(resolve));
  }

  /** Drops the current token and runs the check again. */
  reset(): void {
    if (!this.enabled) return;
    this.setToken(null);
    if (this.api && this.widgetId) {
      this.status = 'loading';
      this.api.reset(this.widgetId);
    } else {
      this.load();
    }
    this.cdr.markForCheck();
  }

  private load(): void {
    this.status = 'loading';
    this.cdr.markForCheck();
    loadTurnstile().then(
      api => this.zone.run(() => this.render(api)),
      () => this.zone.run(() => this.fail()),
    );
  }

  private render(api: TurnstileApi): void {
    const host = this.hostRef?.nativeElement;
    if (this.destroyed || !host) return;
    this.api = api;
    const inZone = <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => this.zone.run(() => { if (!this.destroyed) fn(...args); });

    this.widgetId = api.render(host, {
      sitekey: environment.turnstileSiteKey,
      action: this.action,
      theme: this.theme,
      size: 'flexible',
      appearance: 'interaction-only',
      'response-field': false,
      callback: inZone((token: string) => {
        this.status = 'verified';
        this.setToken(token);
      }),
      'before-interactive-callback': inZone(() => {
        this.status = 'challenge';
        this.cdr.markForCheck();
      }),
      'expired-callback': inZone(() => this.reset()),
      'timeout-callback': inZone(() => this.reset()),
      'error-callback': inZone(() => this.fail()),
    }) ?? null;
  }

  private fail(): void {
    this.status = 'error';
    this.setToken(null);
    this.flushWaiters(null);
    this.cdr.markForCheck();
  }

  private setToken(token: string | null): void {
    if (token === this.token) return;
    this.token = token;
    this.tokenChange.emit(token);
    if (token) this.flushWaiters(token);
    this.cdr.markForCheck();
  }

  private flushWaiters(token: string | null): void {
    const waiters = this.waiters;
    this.waiters = [];
    waiters.forEach(resolve => resolve(token));
  }

}
