import { ChangeDetectorRef, Component, HostBinding, Input, OnChanges, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

import { OffspringWeightService } from '../../services/offspring-weight.service';
import { WeightChartComponent } from '../weight-log/weight-chart.component';
import {
  WEIGHT_UNIT_STORAGE_KEY,
  DEFAULT_WEIGHT_UNIT,
  WeightEntry,
  WeightPoint,
  WeightUnit,
  toWeightPoints,
  deltaTone,
  formatPercent,
  formatWeight,
  formatWeightDelta,
  isWeightUnit,
} from '../../models/offspring-weight';

/** Offspring page (breeder view): latest weight, its change and a link to the litter's weight log. */
@Component({
  selector: 'app-offspring-weight-card',
  standalone: true,
  imports: [CommonModule, RouterModule, WeightChartComponent],
  template: `
    <section class="owc" aria-labelledby="owc-title" data-testid="offspring-weight-card">
      <div class="owc__head">
        <h2 id="owc-title" class="owc__title text-lg font-semibold">Weight</h2>
        <a class="ui-btn ui-btn--secondary ui-btn--sm" [routerLink]="['/breeding', breedingId, 'weights']"
           [queryParams]="{ offspring: offspringId }" data-testid="open-weight-log">
          <i class="bi bi-clipboard2-pulse" aria-hidden="true"></i>
          {{ latest ? 'Weight log' : 'Weigh litter' }}
        </a>
      </div>

      <p class="owc__muted" *ngIf="loading">Loading…</p>
      <p class="owc__muted" *ngIf="!loading && !latest">Not weighed yet. Weigh the whole litter in one go from the weight log.</p>

      <ng-container *ngIf="!loading && latest">
        <div class="owc__now">
          <span class="owc__value">{{ weight(latest.weight_grams) }}</span>
          <span class="owc__delta" *ngIf="latest.delta_grams !== null" [attr.data-tone]="tone(latest.delta_grams)">
            {{ delta(latest.delta_grams) }}<ng-container *ngIf="pct(latest.delta_percent)"> · {{ pct(latest.delta_percent) }}</ng-container>
          </span>
        </div>
        <p class="owc__muted">Weighed {{ when(latest.measured_at) }}</p>
        <app-weight-chart *ngIf="entries.length >= 2" class="owc__chart" [data]="chartData" [unit]="unit"></app-weight-chart>
      </ng-container>
    </section>
  `,
  styles: [`
    .owc__head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.75rem; }
    .owc__title { margin: 0; }
    .owc__now { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.5rem; }
    .owc__value { font-family: var(--font-display); font-size: 1.5rem; font-weight: 500; color: var(--ink); font-variant-numeric: tabular-nums; }
    .owc__delta { padding: 0.0625rem 0.5rem; border-radius: 999px; font-size: 0.8125rem; font-weight: 600; font-variant-numeric: tabular-nums; }
    .owc__delta[data-tone="gain"] { background: var(--success-softer); color: var(--success); }
    .owc__delta[data-tone="loss"] { background: var(--error-softer); color: var(--error); }
    .owc__delta[data-tone="flat"] { background: var(--n-100); color: var(--n-600); }
    .owc__muted { margin: 0.125rem 0 0; font-size: 0.8125rem; color: var(--stone); }
    .owc__chart { margin-top: 0.75rem; }
  `],
})
export class OffspringWeightCardComponent implements OnChanges, OnDestroy {
  @Input() offspringId!: string;
  @Input() breedingId!: number | string;

  entries: WeightEntry[] = [];
  chartData: WeightPoint[] = [];
  /** Not the litter owner (403/404): the log isn't theirs, so show nothing. */
  hidden = false;
  @HostBinding('style.display') get hostDisplay(): string | null {
    return this.hidden ? 'none' : null;
  }
  private request?: Subscription;
  loading = true;
  unit: WeightUnit = DEFAULT_WEIGHT_UNIT;

  constructor(private weights: OffspringWeightService, private cdr: ChangeDetectorRef) {
    const saved = localStorage.getItem(WEIGHT_UNIT_STORAGE_KEY);
    if (isWeightUnit(saved)) this.unit = saved;
  }

  ngOnChanges(): void {
    if (!this.offspringId) return;
    this.loading = true;
    this.request?.unsubscribe(); // a newer offspring wins over a late reply
    this.request = this.weights.getOffspringHistory(this.offspringId).subscribe({
      next: history => {
        this.entries = history.entries || [];
        this.chartData = toWeightPoints(this.entries);
        this.hidden = false;
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        this.entries = [];
        this.chartData = [];
        this.hidden = err?.status === 403 || err?.status === 404;
        this.loading = false;
        this.cdr.detectChanges();
      },
    });
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  get latest(): WeightEntry | null {
    return this.entries.length ? this.entries[this.entries.length - 1] : null;
  }

  weight(g: number) { return formatWeight(g, this.unit); }
  delta(g: number | null) { return formatWeightDelta(g, this.unit); }
  pct(p: number | null) { return formatPercent(p); }
  tone(g: number | null) { return deltaTone(g); }
  when(value: string) {
    return new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
}
