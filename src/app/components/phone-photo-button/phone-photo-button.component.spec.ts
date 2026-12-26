import { fakeAsync, tick, discardPeriodicTasks } from '@angular/core/testing';
import { ChangeDetectorRef, NgZone, SimpleChange } from '@angular/core';
import { PHONE_PHOTO_IDLE_MS, PHONE_PHOTO_POLL_MS, PhonePhotoButtonComponent } from './phone-photo-button.component';

describe('PhonePhotoButtonComponent', () => {
  let c: PhonePhotoButtonComponent;
  let refreshes: number;

  const setIds = (ids: number[]) => {
    const prev = c.storedIds;
    c.storedIds = ids;
    c.ngOnChanges({ storedIds: new SimpleChange(prev, ids, false) });
  };

  beforeEach(() => {
    const zone = { run: (fn: () => void) => fn() } as unknown as NgZone;
    c = new PhonePhotoButtonComponent({ markForCheck() {} } as ChangeDetectorRef, zone);
    c.kind = 'pet';
    c.targetId = 'p-1';
    c.subjectName = 'Luna';
    c.max = 5;
    c.storedIds = [1];
    refreshes = 0;
    c.refresh.subscribe(() => refreshes++);
  });

  afterEach(() => c.ngOnDestroy());

  it('points the QR at the camera page of this record', () => {
    expect(c.targetPath).toBe('/pets/p-1/photos/capture');
    expect(c.continueText).toBe('the camera opens for Luna');
  });

  it('opens the dialog and asks the form to refresh while waiting', fakeAsync(() => {
    c.open();
    expect(c.dialogOpen).toBeTrue();
    expect(c.waiting).toBeTrue();
    tick(PHONE_PHOTO_POLL_MS * 2);
    expect(refreshes).toBe(2);
    c.stop();
    tick(PHONE_PHOTO_POLL_MS * 2);
    expect(refreshes).toBe(2);
  }));

  it('counts photos that arrived and stops at the limit', fakeAsync(() => {
    c.open();
    setIds([1, 2, 3]);
    expect(c.received).toBe(2);
    expect(c.waiting).toBeTrue();
    setIds([1, 2, 3, 4, 5]);
    expect(c.waiting).toBeFalse();
    expect(c.limitReached).toBeTrue();
    // A photo deleted on the desktop makes room again
    setIds([1, 2, 3, 4]);
    expect(c.limitReached).toBeFalse();
  }));

  it('does not count photos the form uploaded itself', fakeAsync(() => {
    c.open();
    c.exclude(2);
    setIds([1, 2, 3]);
    expect(c.received).toBe(1);
    discardPeriodicTasks();
  }));

  it('counts photos picked in the form but not saved against the limit', fakeAsync(() => {
    c.open();
    c.max = 2;  // 5 minus 3 unsaved files
    c.ngOnChanges({ max: new SimpleChange(5, 2, false) });
    setIds([1, 2]);
    expect(c.limitReached).toBeTrue();
    expect(c.waiting).toBeFalse();
  }));

  it('does nothing when the record is full', () => {
    c.storedIds = [1, 2, 3, 4, 5];
    c.open();
    expect(c.dialogOpen).toBeFalse();
    expect(c.waiting).toBeFalse();
  });

  it('stops after idle minutes once the code is closed', fakeAsync(() => {
    c.open();
    c.onDialogClosed();
    tick(PHONE_PHOTO_IDLE_MS + PHONE_PHOTO_POLL_MS * 2);
    expect(c.waiting).toBeFalse();
    expect(c.idleStopped).toBeTrue();
    discardPeriodicTasks();
  }));

  it('resets when the form shows another record', fakeAsync(() => {
    c.open();
    c.targetId = 'p-2';
    c.ngOnChanges({ targetId: new SimpleChange('p-1', 'p-2', false) });
    expect(c.waiting).toBeFalse();
    expect(c.dialogOpen).toBeFalse();
  }));

  it('documents: own page, own words', () => {
    c.kind = 'pet-document';
    expect(c.targetPath).toBe('/pets/p-1/documents/capture');
    expect(c.copy.button).toBe('Scan with phone');
  });

  it('a record that is not saved yet asks the form to save instead of opening a code', () => {
    let asked = 0;
    c.saveFirst.subscribe(() => asked++);
    c.targetId = undefined as any;
    c.onClick();
    expect(asked).toBe(1);
    expect(c.dialogOpen).toBeFalse();
    c.targetId = 'p-2';
    c.onClick();
    expect(asked).toBe(1);
    expect(c.dialogOpen).toBeTrue();
  });
});
