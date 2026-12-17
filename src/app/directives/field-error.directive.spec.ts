import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldErrorDirective } from './field-error.directive';

@Component({
  standalone: true,
  imports: [FieldErrorDirective],
  template: `<input id="f" aria-describedby="hint" [appFieldError]="error">`,
})
class HostComponent {
  error: string | null = null;
}

describe('FieldErrorDirective', () => {
  it('links the current error and sets aria-invalid, then clears both', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#f');
    expect(input.getAttribute('aria-describedby')).toBe('hint');
    expect(input.hasAttribute('aria-invalid')).toBeFalse();

    fixture.componentInstance.error = 'f-error';
    fixture.detectChanges();
    expect(input.getAttribute('aria-describedby')).toBe('hint f-error');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    fixture.componentInstance.error = null;
    fixture.detectChanges();
    expect(input.getAttribute('aria-describedby')).toBe('hint');
    expect(input.hasAttribute('aria-invalid')).toBeFalse();
  });
});
