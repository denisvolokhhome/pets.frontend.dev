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
  const active = document.activeElement;
  const inside = host.contains(active);
  // After a click on plain text focus is on the page around the dialog, but the caret is where the click was
  const caret = active?.contains(host) ? document.getSelection()?.anchorNode : null;
  const from = inside ? active : caret && host.contains(caret) ? caret : null;

  // Compared by position, not "is it the last one": focus may be on a heading (tabindex="-1") past the ends
  const side = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const ahead = from ? items.filter(el => el !== from && from.compareDocumentPosition(el) & side) : [];
  if (inside && ahead.length > 0) return;  // the browser moves on by itself
  const targets = ahead.length > 0 ? ahead : items;
  e.preventDefault();
  targets[e.shiftKey ? targets.length - 1 : 0].focus();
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
