import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ModalService } from '../../services/modal.service';
import { ModalComponent } from './modal.component';

@Component({
  standalone: false,
  template: `<div app-modal modalId="trapTest" [hideHeader]="true">
    <button id="first">First</button><button id="middle">Middle</button>
    <button id="last" *ngIf="!saved">Cancel</button>
  </div>`,
})
class HostComponent { saved = false; }

describe('ModalComponent', () => {
  it('keeps Tab inside after its last button was removed', async () => {
    TestBed.configureTestingModule({ imports: [CommonModule], declarations: [ModalComponent, HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    TestBed.inject(ModalService).open('trapTest');
    await new Promise(resolve => setTimeout(resolve, 150));
    fixture.componentInstance.saved = true;
    fixture.detectChanges();

    const modal = fixture.debugElement.children[0].componentInstance as ModalComponent;
    const middle = fixture.nativeElement.querySelector('#middle') as HTMLElement;
    spyOnProperty(document, 'activeElement').and.returnValue(middle);
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    modal.handleTabKey(tab);
    expect(tab.defaultPrevented).toBeTrue();
  });
});
