import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { PetWeightInputComponent } from './pet-weight-input.component';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, PetWeightInputComponent],
  template: `
    <app-pet-weight-input inputId="a" [formControl]="a"></app-pet-weight-input>
    <app-pet-weight-input inputId="b" [formControl]="b"></app-pet-weight-input>`,
})
class HostComponent {
  a = new FormControl<number | null>(25.5, Validators.required);
  b = new FormControl<number | null>(null, Validators.required);
}

describe('PetWeightInputComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const input = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLInputElement;
  const selects = () => Array.from(fixture.nativeElement.querySelectorAll('select')) as HTMLSelectElement[];
  const type = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const pick = (unit: string) => {
    selects()[0].value = unit;
    selects()[0].dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.removeItem('weight_log_unit');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });
  afterEach(() => localStorage.removeItem('weight_log_unit'));

  it('shows stored kilograms in pounds and leaves them exact until something is typed', () => {
    expect(input('a').value).toBe('56.22');
    expect(selects().map(s => s.value)).toEqual(['lb', 'lb']);
    pick('kg');
    expect(input('a').value).toBe('25.5');
    pick('lb');
    expect(input('a').value).toBe('56.22');
    expect(host.a.value).toBe(25.5);
    expect(host.a.dirty).toBeFalse();
  });

  it('typed pounds become kilograms in the form; switching the unit keeps the weight', () => {
    type('b', '55');
    expect(host.b.value).toBe(24.94758);
    pick('kg');
    expect(input('b').value).toBe('24.948');
    expect(host.b.value).toBe(24.94758);
  });

  it('a unit switched in one field is switched in the other', () => {
    pick('kg');
    expect(selects().map(s => s.value)).toEqual(['kg', 'kg']);
    expect(localStorage.getItem('weight_log_unit')).toBe('kg');
  });

  it('text that is not a weight is explained and blocks the form', () => {
    type('a', '55 lb');
    expect(host.a.invalid).toBeTrue();
    expect(fixture.nativeElement.querySelector('#a-error').textContent).toBe('Enter a number');
    type('a', '0');
    expect(host.a.invalid).toBeTrue();
    type('a', '55,5');
    expect(host.a.valid).toBeTrue();
    expect(fixture.nativeElement.querySelector('#a-error').textContent).toBe('');
  });

  it('a form reset clears the text and the error', () => {
    type('a', 'x');
    host.a.reset();
    fixture.detectChanges();
    expect(input('a').value).toBe('');
    expect(fixture.nativeElement.querySelector('#a-error').textContent).toBe('');
  });

  it('a number too heavy in kg is read again after switching to lb', () => {
    pick('kg');
    type('a', '200');
    expect(host.a.value).toBeNull();
    pick('lb');
    expect(input('a').value).toBe('200');
    expect(host.a.value).toBe(90.718474);
  });
});
