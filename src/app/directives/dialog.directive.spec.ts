import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { DialogDirective } from './dialog.directive';

@Component({
  standalone: true,
  imports: [CommonModule, DialogDirective],
  template: `
    <button id="opener" (click)="open = true">Open</button>
    <a id="page-link" href="/x">Page link</a>
    <div *ngIf="open" id="dialog" role="dialog" aria-modal="true" appDialog (dialogClose)="open = false; closed = closed + 1">
      <button id="first">First</button>
      <button id="second" (click)="inner = true">Second</button>
      <input id="combo" role="combobox" [attr.aria-expanded]="listOpen">
      <button id="last">Last</button>
      <div *ngIf="inner" id="inner" role="dialog" appDialog (dialogClose)="inner = false">
        <button id="inner-btn">Inner</button>
      </div>
    </div>
    <div id="drawer" role="dialog" [appDialog]="drawerOpen" (dialogClose)="drawerOpen = false">
      <button id="drawer-btn">In drawer</button>
    </div>
  `,
})
class HostComponent {
  open = false;
  inner = false;
  drawerOpen = false;
  listOpen = false;
  closed = 0;
}

const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve)));
const byId = (id: string) => document.getElementById(id) as HTMLElement;
function key(k: string, shiftKey = false): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e;
}

describe('DialogDirective (shared modal focus management)', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await frame();
  });

  afterEach(() => fixture.nativeElement.remove());

  async function openDialog(): Promise<void> {
    byId('opener').focus();
    host.open = true;
    fixture.detectChanges();
    await frame();
  }

  it('moves focus into the dialog and makes the page behind it inert', async () => {
    await openDialog();
    expect(document.activeElement?.id).toBe('first');
    expect(byId('opener').closest('[inert]')).not.toBeNull();
    expect(byId('page-link').closest('[inert]')).not.toBeNull();
    expect(byId('dialog').closest('[inert]')).toBeNull();
  });

  it('keeps Tab and Shift+Tab inside the dialog', async () => {
    await openDialog();
    byId('last').focus();
    expect(key('Tab').defaultPrevented).toBeTrue();
    expect(document.activeElement?.id).toBe('first');
    expect(key('Tab', true).defaultPrevented).toBeTrue();
    expect(document.activeElement?.id).toBe('last');
  });

  it('closes on Escape and returns focus to the opener, restoring the page', async () => {
    await openDialog();
    key('Escape');
    fixture.detectChanges();
    await frame();
    expect(host.open).toBeFalse();
    expect(document.activeElement?.id).toBe('opener');
    expect(byId('opener').closest('[inert]')).toBeNull();
    expect(byId('page-link').closest('[inert]')).toBeNull();
  });

  it('leaves Escape to an expanded combobox inside it (its list closes first)', async () => {
    await openDialog();
    host.listOpen = true;
    fixture.detectChanges();
    byId('combo').focus();
    key('Escape');
    fixture.detectChanges();
    expect(host.open).toBeTrue();
    host.listOpen = false;
    fixture.detectChanges();
    key('Escape');
    fixture.detectChanges();
    expect(host.open).toBeFalse();
  });

  it('Escape closes only the topmost dialog', async () => {
    await openDialog();
    byId('second').focus();
    host.inner = true;
    fixture.detectChanges();
    await frame();
    expect(document.activeElement?.id).toBe('inner-btn');

    key('Escape');
    fixture.detectChanges();
    await frame();
    expect(host.inner).toBeFalse();
    expect(host.open).toBeTrue();
    expect(host.closed).toBe(0);
    expect(document.activeElement?.id).toBe('second');
  });

  it('keeps a closed, still-rendered panel out of the tab order and accessibility tree', async () => {
    const drawer = byId('drawer');
    expect(drawer.hasAttribute('inert')).toBeTrue();
    expect(drawer.getAttribute('aria-hidden')).toBe('true');

    byId('opener').focus();
    host.drawerOpen = true;
    fixture.detectChanges();
    await frame();
    expect(drawer.hasAttribute('inert')).toBeFalse();
    expect(document.activeElement?.id).toBe('drawer-btn');

    host.drawerOpen = false;
    fixture.detectChanges();
    await frame();
    expect(drawer.hasAttribute('inert')).toBeTrue();
    expect(document.activeElement?.id).toBe('opener');
  });
});
