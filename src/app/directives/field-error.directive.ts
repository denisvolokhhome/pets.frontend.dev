import { Directive, ElementRef, Input, OnChanges } from '@angular/core';

/**
 * Ties a form control to the element that shows its current error, for screen readers.
 *
 *   <input id="email" [appFieldError]="showError('email') ? 'email-error' : null" aria-describedby="email-hint">
 *   <small id="email-error" *ngIf="showError('email')">Email is required</small>
 *
 * While an error id is given the control gets aria-invalid="true" and the id is added to
 * aria-describedby (after any static ids such as a hint); with null both are removed again,
 * so the field is announced with its name and only its current error.
 */
@Directive({
  selector: '[appFieldError]',
  standalone: true,
})
export class FieldErrorDirective implements OnChanges {
  /** id of the visible error element (several ids separated by spaces), or null when valid. */
  @Input() appFieldError: string | null | undefined = null;

  private baseDescribedBy: string[] | null = null;

  constructor(private el: ElementRef<HTMLElement>) {}

  ngOnChanges(): void {
    const host = this.el.nativeElement;
    if (this.baseDescribedBy === null) {
      this.baseDescribedBy = (host.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    }
    const errorIds = (this.appFieldError || '').split(/\s+/).filter(Boolean);
    const ids = [...this.baseDescribedBy, ...errorIds.filter(id => !this.baseDescribedBy!.includes(id))];
    if (ids.length) host.setAttribute('aria-describedby', ids.join(' '));
    else host.removeAttribute('aria-describedby');
    if (errorIds.length) host.setAttribute('aria-invalid', 'true');
    else host.removeAttribute('aria-invalid');
  }
}
