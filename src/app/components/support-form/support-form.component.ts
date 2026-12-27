import { Component, ElementRef, EventEmitter, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { FieldErrorDirective } from '../../directives/field-error.directive';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { SupportCategory, SupportRequest } from '../../models/support';
import { SUPPORT_EMAIL, SupportService } from '../../services/support.service';

const MESSAGE_MIN = 10;
const MESSAGE_MAX = 5000;

/** The backend counts characters after trimming. */
function messageLength(control: AbstractControl<string>): ValidationErrors | null {
  const length = control.value.trim().length;
  return length < MESSAGE_MIN || length > MESSAGE_MAX ? { messageLength: true } : null;
}

/** "Contact support" form for signed-in users: the header dialog and Settings → Support. */
@Component({
  selector: 'app-support-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, FieldErrorDirective],
  templateUrl: './support-form.component.html',
  styleUrls: ['./support-form.component.css'],
})
export class SupportFormComponent implements OnInit, OnDestroy {
  /** The user followed the link to the new conversation. */
  @Output() conversationOpened = new EventEmitter<void>();

  readonly messageMax = MESSAGE_MAX;
  readonly form = new FormGroup({
    category: new FormControl('', { nonNullable: true }),
    subject: new FormControl('', { nonNullable: true }),
    message: new FormControl('', { nonNullable: true, validators: messageLength }),
  });
  categories: SupportCategory[] = [];
  submitting = false;
  error = '';
  /** The request just created; replaces the form with a confirmation. */
  created: SupportRequest | null = null;

  /** The confirmation takes the focus: the Submit button that had it is gone. */
  @ViewChild('confirmation') set confirmation(el: ElementRef<HTMLElement> | undefined) {
    el?.nativeElement.focus();
  }

  /** Kept from the start: on sign-out the current user is gone before the form is. */
  private userId?: string;
  private closed = false;

  constructor(private support: SupportService, private auth: AuthService, private toast: ToastService) {}

  ngOnInit(): void {
    this.userId = this.auth.currentUser?.id;
    const draft = this.support.draft;
    if (draft && draft.userId === this.userId) this.form.patchValue(draft.value);
    // The category is optional: without the list the form just doesn't ask for it
    this.support.getCategories().subscribe({ next: list => (this.categories = list), error: () => {} });
  }

  ngOnDestroy(): void {
    this.closed = true;
    // Closed while sending: whether the text is still needed is known when the answer comes
    if (!this.submitting) this.saveDraft();
  }

  private saveDraft(): void {
    const userId = this.userId ?? this.auth.currentUser?.id;
    this.support.draft = userId ? { userId, value: this.form.getRawValue() } : null;
  }

  get showMessageError(): boolean {
    return this.form.controls.message.touched && this.form.controls.message.invalid;
  }

  submit(): void {
    if (this.submitting) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { category, subject, message } = this.form.getRawValue();
    this.submitting = true;
    this.support.draft = null;
    this.error = '';
    this.support.createRequest({
      message: message.trim(),
      subject: subject.trim() || undefined,
      category: category || undefined,
    }).pipe(finalize(() => (this.submitting = false))).subscribe({
      next: request => {
        this.created = request;
        this.form.reset();
        if (this.closed) this.toast.success("We'll reply in Messages.", `We got your request #${request.request_number}`);
      },
      error: (err: HttpErrorResponse) => {
        this.error = this.describe(err);
        if (!this.closed) return;
        this.saveDraft();
        this.toast.error(this.error, 'Contact support');
      },
    });
  }

  startNew(): void {
    this.created = null;
  }

  private describe(err: HttpErrorResponse): string {
    if (err.status === 429) {
      return `You've sent several requests in the last hour. Please try again later or email ${SUPPORT_EMAIL}.`;
    }
    const detail = err.error?.detail;
    if ((err.status === 400 || err.status === 422) && typeof detail === 'string') return detail;
    return "Your request wasn't sent. Your text is still here, please try again.";
  }
}
