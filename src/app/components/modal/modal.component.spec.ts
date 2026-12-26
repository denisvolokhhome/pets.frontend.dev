import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalService } from '../../services/modal.service';
import { trapTabInModal } from '../../utils/modal-focus-trap';
import { ModalComponent } from './modal.component';

@Component({
  standalone: false,
  template: `<button id="behind">Behind</button>
  <div app-modal modalId="trapTest" [hideHeader]="true">
    <button id="first">First</button><button id="middle">Middle</button>
    <button id="last" *ngIf="!saved">Cancel</button>
  </div>`,
})
class HostComponent { saved = false; }

describe('ModalComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const tab = (shiftKey = false) => {
    const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(e);
    return document.activeElement!.id;
  };
  const focus = (id: string) => document.getElementById(id)!.focus();

  beforeEach(async () => {
    document.addEventListener('keydown', trapTabInModal);  // as main.ts does
    TestBed.configureTestingModule({ imports: [CommonModule], declarations: [ModalComponent, HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    focus('behind');
    TestBed.inject(ModalService).open('trapTest');
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve, 150));
  });
  afterEach(() => document.removeEventListener('keydown', trapTabInModal));

  it('wraps Tab and Shift+Tab', () => {
    expect(document.activeElement!.id).toBe('first');
    expect(tab(true)).toBe('last');
    expect(tab()).toBe('first');
  });

  it('keeps Tab inside after its last button was removed', () => {
    fixture.componentInstance.saved = true;
    fixture.detectChanges();
    focus('middle');
    expect(tab()).toBe('first');
    expect(tab(true)).toBe('middle');
  });

  it('leaves Tab alone when it is closed', () => {
    TestBed.inject(ModalService).close('trapTest');
    fixture.detectChanges();
    focus('behind');
    expect(tab()).toBe('behind');
    expect(tab(true)).toBe('behind');
  });
});
