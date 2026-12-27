import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { DialogDirective } from '../../directives/dialog.directive';
import { SUPPORT_EMAIL } from '../../services/support.service';
import { SupportFormComponent } from '../support-form/support-form.component';

/** Pages to come back to after signing in; the rest are part of signing in or carry one-time tokens. */
const NO_RETURN_PATHS = /^\/($|[?#]|(login|logout|register|reset-password|verify-email|auth|m|search-alerts)(\/|\?|#|$))/;

/** "Contact support" popup, opened from the header. Render it with *ngIf while it should be open. */
@Component({
  selector: 'app-support-dialog',
  standalone: true,
  imports: [CommonModule, RouterLink, DialogDirective, SupportFormComponent],
  templateUrl: './support-dialog.component.html',
  styleUrls: ['./support-dialog.component.css'],
})
export class SupportDialogComponent {
  @Input() signedIn = false;
  @Output() closed = new EventEmitter<void>();

  readonly supportEmail = SUPPORT_EMAIL;
  readonly authParams: { returnUrl: string } | null;

  constructor(router: Router) {
    this.authParams = NO_RETURN_PATHS.test(router.url) ? null : { returnUrl: router.url };
  }
}
