import { Directive, ElementRef, EventEmitter, Input, NgZone, OnDestroy, Output } from '@angular/core';

/** Elements that can take keyboard focus inside a dialog. */
const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', 'iframe', '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Shared modal behaviour for any element with role="dialog".
 *
 *   <div role="dialog" aria-modal="true" appDialog (dialogClose)="open = false">…</div>
 *   <div role="dialog" [appDialog]="drawerOpen" (dialogClose)="close()">…</div>   (always rendered)
 *
 * While active it:
 * - moves focus into the dialog (the `[autofocus]`/`[data-dialog-initial]` element, else the
 *   first focusable one, else the dialog itself) and keeps Tab / Shift+Tab inside it;
 * - makes everything outside it `inert`, so neither the keyboard nor screen readers reach the
 *   page behind it (only the elements it changed are restored afterwards);
 * - emits `dialogClose` on Escape, only for the topmost open dialog (an expanded combobox
 *   inside it gets that Escape first, to close its list);
 * - returns focus to the element that opened it when it closes or is destroyed.
 * A backdrop rendered as a sibling of the dialog needs `data-dialog-backdrop` to stay clickable.
 * An inactive dialog that stays in the DOM (drawers) is itself made `inert` and aria-hidden.
 *
 * Overlays that PrimeNG appends to <body> after the dialog opened stay usable (only siblings
 * present at open time are made inert).
 */
@Directive({
  selector: '[appDialog]',
  standalone: true,
})
export class DialogDirective implements OnDestroy {
  /** Open dialogs, topmost last. Escape and the focus trap only act on the last one. */
  private static stack: DialogDirective[] = [];

  @Output() dialogClose = new EventEmitter<void>();

  private active = false;
  private opener: HTMLElement | null = null;
  private inerted: HTMLElement[] = [];
  private readonly onKeydown = (e: KeyboardEvent) => this.handleKeydown(e);

  constructor(private el: ElementRef<HTMLElement>, private zone: NgZone) {}

  /** `appDialog` with no value (or `true`) is open while rendered; pass a boolean for always-rendered panels. */
  @Input()
  set appDialog(value: boolean | '' | null | undefined) {
    const open = value === '' || value === undefined || value === null ? true : !!value;
    // Defer the first activation until the view (and *ngIf content) is rendered.
    queueMicrotask(() => (open ? this.activate() : this.deactivate(true)));
  }

  ngOnDestroy(): void {
    this.deactivate(false);
  }

  static get openCount(): number {
    return DialogDirective.stack.length;
  }

  private get host(): HTMLElement {
    return this.el.nativeElement;
  }

  private activate(): void {
    if (this.active || !this.host.isConnected) return;
    this.active = true;
    this.host.removeAttribute('inert');
    this.host.removeAttribute('aria-hidden');
    const focused = document.activeElement as HTMLElement | null;
    this.opener = focused && focused !== document.body && !this.host.contains(focused) ? focused : null;
    DialogDirective.stack.push(this);
    this.isolate();
    this.zone.runOutsideAngular(() => {
      document.addEventListener('keydown', this.onKeydown, true);
    });
    // Wait a frame so content rendered with the dialog (and CSS transitions) exists.
    requestAnimationFrame(() => this.active && this.focusInitial());
  }

  /** @param hideHost keep a closed, still-rendered panel out of the tab order and a11y tree. */
  private deactivate(hideHost: boolean): void {
    if (hideHost) {
      this.host.setAttribute('inert', '');
      this.host.setAttribute('aria-hidden', 'true');
    }
    if (!this.active) return;
    this.active = false;
    document.removeEventListener('keydown', this.onKeydown, true);
    this.inerted.forEach(el => el.removeAttribute('inert'));
    this.inerted = [];
    DialogDirective.stack = DialogDirective.stack.filter(d => d !== this);
    const opener = this.opener;
    this.opener = null;
    // The dialog below (if any) takes over again; it is no longer inert because we only
    // removed what we added. Return focus to whoever opened this one.
    if (opener && opener.isConnected) {
      opener.focus({ preventScroll: true });
    } else {
      DialogDirective.stack[DialogDirective.stack.length - 1]?.focusInitial();
    }
  }

  private get isTop(): boolean {
    return DialogDirective.stack[DialogDirective.stack.length - 1] === this;
  }

  /** Make every sibling of the dialog and of each of its ancestors inert (the "aria-hidden outside" pattern). */
  private isolate(): void {
    let node: HTMLElement | null = this.host;
    while (node && node !== document.body && node.parentElement) {
      for (const sibling of Array.from(node.parentElement.children) as HTMLElement[]) {
        if (sibling === node || sibling.hasAttribute('inert') || sibling.hasAttribute('data-dialog-backdrop')) continue;
        if (['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE'].includes(sibling.tagName)) continue;
        sibling.setAttribute('inert', '');
        this.inerted.push(sibling);
      }
      node = node.parentElement;
    }
  }

  private focusables(): HTMLElement[] {
    return (Array.from(this.host.querySelectorAll(FOCUSABLE)) as HTMLElement[])
      .filter(el => !el.closest('[inert]') && (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0));
  }

  focusInitial(): void {
    if (this.host.contains(document.activeElement)) return;
    const preferred = this.host.querySelector<HTMLElement>('[data-dialog-initial], [autofocus]');
    const target = preferred ?? this.focusables()[0] ?? this.host;
    if (target === this.host && !this.host.hasAttribute('tabindex')) this.host.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  private handleKeydown(e: KeyboardEvent): void {
    if (!this.isTop) return;
    if (e.key === 'Escape') {
      // An open suggestion list inside the dialog closes first (the combobox handles that key)
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[role="combobox"][aria-expanded="true"]')) return;
      e.preventDefault();
      e.stopPropagation();
      this.zone.run(() => this.dialogClose.emit());
      return;
    }
    if (e.key !== 'Tab') return;
    const items = this.focusables();
    if (items.length === 0) {
      e.preventDefault();
      this.host.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (current === first || !this.host.contains(current))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (current === last || !this.host.contains(current))) {
      e.preventDefault();
      first.focus();
    }
  }
}
