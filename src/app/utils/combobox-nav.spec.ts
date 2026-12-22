import { ComboboxHost, ComboboxNav } from './combobox-nav';

describe('ComboboxNav (APG list autocomplete)', () => {
  let nav: ComboboxNav;
  let host: ComboboxHost<string> & { picked: string[] };

  const key = (k: string) => new KeyboardEvent('keydown', { key: k, cancelable: true });

  beforeEach(() => {
    nav = new ComboboxNav('opt');
    host = {
      items: ['Golden Retriever', 'Golden Retriever Mix', 'Goldendoodle'],
      open: true,
      picked: [],
      setOpen(open) { this.open = open; },
      select(item) { this.picked.push(item); },
    };
  });

  it('highlights the first suggestion when they arrive, and nothing when asked not to', () => {
    nav.reset(3);
    expect(nav.activeIndex).toBe(0);
    expect(nav.activeDescendant(true, 3)).toBe('opt-0');
    expect(nav.activeDescendant(false, 3)).toBeNull();
    nav.reset(3, false);
    expect(nav.activeDescendant(true, 3)).toBeNull();
  });

  it('arrows move the highlight and wrap', () => {
    nav.reset(3);
    nav.handleKeydown(key('ArrowDown'), host);
    nav.handleKeydown(key('ArrowDown'), host);
    expect(nav.activeIndex).toBe(2);
    nav.handleKeydown(key('ArrowDown'), host);
    expect(nav.activeIndex).toBe(0);
    nav.handleKeydown(key('ArrowUp'), host);
    expect(nav.activeIndex).toBe(2);
  });

  it('ArrowDown opens a closed list on its first option', () => {
    host.open = false;
    const e = key('ArrowDown');
    expect(nav.handleKeydown(e, host)).toBeTrue();
    expect(host.open).toBeTrue();
    expect(nav.activeIndex).toBe(0);
    expect(e.defaultPrevented).toBeTrue();
  });

  it('Enter picks the highlighted option and is consumed', () => {
    nav.reset(3);
    nav.handleKeydown(key('ArrowDown'), host);
    const e = key('Enter');
    expect(nav.handleKeydown(e, host)).toBeTrue();
    expect(host.picked).toEqual(['Golden Retriever Mix']);
    expect(e.defaultPrevented).toBeTrue();
  });

  it('Enter with a closed list or no highlight is left to the caller', () => {
    expect(nav.handleKeydown(key('Enter'), host)).toBeFalse();
    nav.reset(3);
    host.open = false;
    expect(nav.handleKeydown(key('Enter'), host)).toBeFalse();
    expect(host.picked).toEqual([]);
  });

  it('Escape closes an open list and stops there', () => {
    nav.reset(3);
    const e = key('Escape');
    spyOn(e, 'stopPropagation');
    expect(nav.handleKeydown(e, host)).toBeTrue();
    expect(host.open).toBeFalse();
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(nav.handleKeydown(key('Escape'), host)).toBeFalse();
  });
});
