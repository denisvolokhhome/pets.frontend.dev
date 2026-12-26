/** Elements that can take keyboard focus inside a dialog. */
const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', 'iframe', '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const MODAL = '[aria-modal="true"]';

export function focusablesIn(host: HTMLElement): HTMLElement[] {
  return Array.from(host.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter(el => !el.closest('[inert]') && el.getClientRects().length > 0);
}

/** Keeps Tab and Shift+Tab inside `host`: wraps at both ends, and pulls focus in when it is outside. */
export function wrapTab(host: HTMLElement, e: KeyboardEvent): void {
  const items = focusablesIn(host);
  if (items.length === 0) {
    e.preventDefault();
    host.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const current = document.activeElement;
  const outside = !host.contains(current);
  if (e.shiftKey && (outside || current === first || current === host)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (outside || current === last)) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * The open modal the user sees on top: the one drawn at the middle of its own box. That
 * leaves out drawers parked off screen and modals covered by another one.
 */
export function topModal(): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>(MODAL)).find(modal => {
    const box = modal.getBoundingClientRect();
    const left = Math.max(box.left, 0), right = Math.min(box.right, innerWidth);
    const top = Math.max(box.top, 0), bottom = Math.min(box.bottom, innerHeight);
    if (right <= left || bottom <= top) return false;
    return document.elementFromPoint((left + right) / 2, (top + bottom) / 2)?.closest(MODAL) === modal;
  }) ?? null;
}

/**
 * App-wide keydown listener (registered in main.ts): Tab and Shift+Tab can't leave the open
 * modal. It covers every element with aria-modal="true", so a dialog needs nothing else.
 */
export function trapTabInModal(e: KeyboardEvent): void {
  if (e.key !== 'Tab' || e.defaultPrevented) return;
  const modal = topModal();
  if (modal) wrapTab(modal, e);
}
