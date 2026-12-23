import { fakeAsync, flushMicrotasks, tick, discardPeriodicTasks } from '@angular/core/testing';
import { ChangeDetectorRef, ElementRef, NgZone } from '@angular/core';
import { of } from 'rxjs';
import { MobileSigninService } from '../../services/mobile-signin.service';
import { PhoneQrDialogComponent } from './phone-qr-dialog.component';

describe('PhoneQrDialogComponent', () => {
  let c: PhoneQrDialogComponent;
  let service: jasmine.SpyObj<MobileSigninService>;
  let status: string;

  beforeEach(() => {
    status = 'pending';
    service = jasmine.createSpyObj('MobileSigninService', ['createCode', 'status']);
    service.createCode.and.returnValue(of({ id: 'c-1', url: 'https://x/m#abc', expires_at: '', expires_in: 120 }));
    service.status.and.callFake(() => of({ status: status as any }));
    const zone = { run: (fn: () => void) => fn() } as unknown as NgZone;
    c = new PhoneQrDialogComponent(service, new ElementRef(document.createElement('div')), { markForCheck() {} } as ChangeDetectorRef, zone);
    c.targetPath = '/pets/p-1/photos/capture';
  });

  afterEach(() => c.ngOnDestroy());

  it('asks for a code for its target path and closes once the phone is connected', fakeAsync(() => {
    let closed = 0;
    c.closed.subscribe(() => closed++);
    c.ngOnInit();
    flushMicrotasks();
    tick(50);
    expect(service.createCode).toHaveBeenCalledWith('/pets/p-1/photos/capture');
    expect(c.state).toBe('ready');
    status = 'used';
    tick(2000);
    expect(c.state).toBe('used');
    tick(2500);
    expect(closed).toBe(1);
    discardPeriodicTasks();
  }));

  it('Escape closes it once and never reaches the modal underneath', () => {
    let closed = 0;
    let modalSaw = 0;
    const modalListener = () => modalSaw++;
    document.addEventListener('keydown', modalListener);  // like the modal's document listener
    c.closed.subscribe(() => closed++);
    c.ngOnInit();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    document.removeEventListener('keydown', modalListener);
    expect(closed).toBe(1);
    expect(modalSaw).toBe(1);  // the second Escape, after the dialog closed, is the modal's
  });
});
