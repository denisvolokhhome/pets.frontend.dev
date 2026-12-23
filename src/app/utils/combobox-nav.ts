/**
 * Keyboard model of an editable combobox with a suggestion list (W3C APG "list autocomplete
 * with automatic selection"): focus stays in the input, the input's aria-activedescendant
 * names the highlighted option, and every option has its own id.
 *
 * - typing highlights the first suggestion, so Enter always picks what is highlighted;
 * - ArrowDown / ArrowUp move the highlight (wrapping) and open a closed list;
 * - Enter with an open list picks the highlighted option instead of submitting the form;
 * - Escape closes an open list (and is not passed on, e.g. to a dialog around the field).
 *
 * The host keeps its own list and open state and passes them in; mouse clicks call the same
 * select action as Enter.
 */
export interface ComboboxHost<T> {
  items: T[];
  open: boolean;
  setOpen(open: boolean): void;
  select(item: T): void;
}

export class ComboboxNav {
  /** Index of the highlighted option, -1 for none. */
  activeIndex = -1;

  constructor(private readonly idPrefix: string) {}

  optionId(index: number): string {
    return `${this.idPrefix}-${index}`;
  }

  /** Value for the input's aria-activedescendant. */
  activeDescendant(open: boolean, count: number): string | null {
    return open && this.activeIndex >= 0 && this.activeIndex < count ? this.optionId(this.activeIndex) : null;
  }

  /** New suggestions arrived: highlight the first one when there are any. */
  reset(count: number, highlightFirst = true): void {
    this.activeIndex = highlightFirst && count > 0 ? 0 : -1;
  }

  /**
   * Handles a keydown in the input. Returns true when the key was used by the list (the
   * caller must then not run its own Enter action, such as Search).
   */
  handleKeydown<T>(event: KeyboardEvent, host: ComboboxHost<T>): boolean {
    const count = host.items.length;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (count === 0) return false;
        event.preventDefault();
        const down = event.key === 'ArrowDown';
        if (!host.open) {
          host.setOpen(true);
          this.activeIndex = down ? 0 : count - 1;
        } else if (this.activeIndex < 0) {
          this.activeIndex = down ? 0 : count - 1;
        } else {
          this.activeIndex = (this.activeIndex + (down ? 1 : -1) + count) % count;
        }
        this.scrollIntoView();
        return true;
      }
      case 'Enter': {
        if (!host.open || this.activeIndex < 0 || this.activeIndex >= count) return false;
        event.preventDefault();
        host.select(host.items[this.activeIndex]);
        this.activeIndex = -1;
        return true;
      }
      case 'Escape': {
        if (!host.open) return false;
        event.preventDefault();
        event.stopPropagation();
        host.setOpen(false);
        this.activeIndex = -1;
        return true;
      }
      default:
        return false;
    }
  }

  private scrollIntoView(): void {
    if (typeof document === 'undefined') return;
    const id = this.optionId(this.activeIndex);
    // After the list renders (it may have just opened)
    setTimeout(() => document.getElementById(id)?.scrollIntoView?.({ block: 'nearest' }));
  }
}
