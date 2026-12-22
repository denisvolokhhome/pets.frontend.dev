import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SearchAlertOutcome } from 'src/app/models/search-alert';

let nextId = 0;

/** Where the "Notify me" request stands; 'idle' until the user presses the button. */
export type SearchAlertCtaState = 'idle' | 'saving' | SearchAlertOutcome;

/**
 * Empty pet search card: what was searched (chips), "No pets found within 60 miles of
 * 10001", the ways out that can work (Expand to 60 mi, Clear filters, Change ZIP,
 * Browse breeders) and, with search alerts on, "Notify me when pets are available"
 * (pet seekers). Presentational: the search page decides what each button does.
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

  /** The result type on screen: Pets (offspring view) or Breeders (map + list) */
  @Input() mode: 'pets' | 'breeders' = 'pets';
  /** The searched ZIP, miles, animal type label ("Dogs") and breed name */
  @Input() zipCode: string | null = null;
  @Input() radius = 40;
  @Input() kindLabel: string | null = null;
  @Input() breedName: string | null = null;
  /** Breeders found by the same search: Pets offers to browse them; Breeders says they have no pets */
  @Input() breederCount = 0;
  /** Animal type, breed or "Has offspring" narrow the search: offer Clear filters */
  @Input() hasFilters = false;
  /** "Has offspring" is on (shown as a chip in Breeders) */
  @Input() onlyWithOffspring = false;

  @Output() notify = new EventEmitter<void>();
  @Output() widenRadius = new EventEmitter<void>();
  @Output() changeArea = new EventEmitter<void>();
  @Output() clearFilters = new EventEmitter<void>();
  @Output() browseBreeders = new EventEmitter<void>();

  get saved(): boolean {
    return this.state === 'created' || this.state === 'existing';
  }

  /** The button stays while the alert can still be saved from here */
  get showButton(): boolean {
    return this.alertsEnabled && (this.state === 'idle' || this.state === 'saving' || this.state === 'error');
  }

  get canBrowseBreeders(): boolean {
    return this.mode === 'pets' && this.breederCount > 0;
  }

  /** "No pets found within 60 miles of 10001" */
  get title(): string {
    const what = this.mode === 'pets' ? 'No pets found'
      : this.breederCount > 0 ? 'No available pets' : 'No breeders found';
    const miles = `${this.radius} ${this.radius === 1 ? 'mile' : 'miles'}`;
    return `${what} within ${miles} ${this.zipCode ? 'of ' + this.zipCode : 'of you'}`;
  }

  /** "Try another ZIP code or browse breeders in this area.": only advice the buttons can follow */
  get advice(): string {
    const tips: string[] = [];
    if (!this.atMaxRadius) tips.push(`expand the search to ${this.maxRadius} miles`);
    if (this.hasFilters) tips.push('clear filters');
    tips.push('try another ZIP code');
    if (this.canBrowseBreeders) tips.push('browse breeders in this area');
    const text = tips.length > 1 ? `${tips.slice(0, -1).join(', ')} or ${tips[tips.length - 1]}` : tips[0];
    return text.charAt(0).toUpperCase() + text.slice(1) + '.';
  }
}
