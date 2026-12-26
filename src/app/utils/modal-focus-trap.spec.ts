import { topModal, trapTabInModal } from './modal-focus-trap';

describe('trapTabInModal', () => {
  let root: HTMLElement;
  const el = (id: string) => document.getElementById(id)!;
  const box = (left: string, z = 1) => `position:fixed; top:20px; left:${left}; width:200px; height:100px; background:#fff; z-index:${z}`;
  const tab = (from: string, shiftKey = false) => {
    el(from).focus();
    const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true });
    trapTabInModal(e);
    return [document.activeElement!.id, e.defaultPrevented];
  };

  beforeEach(() => {
    root = document.createElement('div');
    document.body.appendChild(root);
  });
  afterEach(() => root.remove());

  it('wraps at both ends, lets Tab through in the middle, and pulls focus in from the page', () => {
    root.innerHTML = `<button id="page">Page</button>
      <div id="m" aria-modal="true" style="${box('20px')}">
        <button id="a">A</button><button id="b">B</button><button id="c">C</button><button disabled>D</button>
      </div>`;
    expect(tab('c')).toEqual(['a', true]);
    expect(tab('a', true)).toEqual(['c', true]);
    expect(tab('b')).toEqual(['b', false]);
    expect(tab('b', true)).toEqual(['b', false]);
    expect(tab('page')).toEqual(['a', true]);
    expect(tab('page', true)).toEqual(['c', true]);
  });

  it('wraps from a focused heading before the first control, and from text after the last one', () => {
    root.innerHTML = `<div aria-modal="true" style="${box('20px')}"><h2 id="title" tabindex="-1">T</h2>
      <button id="a">A</button><button id="b">B</button><p id="end" tabindex="-1">End</p></div>`;
    expect(tab('title', true)).toEqual(['b', true]);
    expect(tab('title')).toEqual(['title', false]);  // the browser goes on to A
    expect(tab('end')).toEqual(['a', true]);
  });

  it('after a click on plain text, Tab goes on from there', () => {
    root.innerHTML = `<div aria-modal="true" style="${box('20px')}">
      <button id="a">A</button><p id="text">Text</p><button id="b">B</button></div>`;
    el('a').focus();
    el('a').blur();
    document.getSelection()!.collapse(el('text').firstChild, 1);
    const e = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    trapTabInModal(e);
    expect(document.activeElement!.id).toBe('b');
    document.getSelection()!.removeAllRanges();
  });

  it('works on the modal on top, also when it is nested in the one below', () => {
    root.innerHTML = `<div id="below" aria-modal="true" style="${box('20px')}"><button id="a">A</button>
      <div id="above" aria-modal="true" style="${box('20px', 5)}"><button id="x">X</button><button id="y">Y</button></div></div>`;
    expect(topModal()!.id).toBe('above');
    expect(tab('a')).toEqual(['x', true]);
    expect(tab('x', true)).toEqual(['y', true]);
  });

  it('ignores a closed drawer parked off screen and a hidden modal', () => {
    root.innerHTML = `<button id="page">Page</button>
      <div aria-modal="true" style="${box('-400px')}"><button>A</button></div>
      <div aria-modal="true" style="display:none"><button>B</button></div>`;
    expect(topModal()).toBeNull();
    expect(tab('page')).toEqual(['page', false]);
  });
});
