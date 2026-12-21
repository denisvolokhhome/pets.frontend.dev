import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SearchAlertOutcome } from 'src/app/models/search-alert';

let nextId = 0;

/** Where the "Notify me" request stands; 'idle' until the user presses the button. */
export type SearchAlertCtaState = 'idle' | 'saving' | SearchAlertOutcome;

/**
 * Empty pet search card: "No available pets nearby", a "Notify me" button that
 * saves the search as an alert (pet seekers), and ways to widen the search.
 * Presentational: the search page decides what pressing the button does.
 */
@Component({
  selector: 'app-search-alert-cta',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './search-alert-cta.component.html',
  styleUrls: ['./search-alert-cta.component.css'],
})
export class SearchAlertCtaComponent {
  /** The page can show the card twice (results list and Offspring view) */
  readonly titleId = `sa-cta-title-${++nextId}`;

  /** environment.enableSearchAlerts: without it the card only suggests other searches */
  @Input() alertsEnabled = false;
  @Input() state: SearchAlertCtaState = 'idle';
  /** Where the alert emails go (the signed-in account's email) */
  @Input() email: string | null = null;
  /** No account yet: the button leads to pet seeker sign-up first */
  @Input() signedIn = false;
  /** The search already uses the widest radius, so suggest another area instead */
  @Input() atMaxRadius = false;
  @Input() maxRadius = 60;

  @Output() notify = new EventEmitter<void>();
  @Output() widenRadius = new EventEmitter<void>();
  @Output() changeArea = new EventEmitter<void>();

  get saved(): boolean {
    return this.state === 'created' || this.state === 'existing';
  }

  /** The button stays while the alert can still be saved from here */
  get showButton(): boolean {
    return this.alertsEnabled && (this.state === 'idle' || this.state === 'saving' || this.state === 'error');
  }
}
