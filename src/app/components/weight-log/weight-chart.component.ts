import { Component, Input, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DEFAULT_WEIGHT_UNIT, WeightPoint, WeightUnit, formatWeight } from '../../models/offspring-weight';

interface ChartPoint {
  x: number;
  y: number;
  label: string;
}

/** Small line chart of one offspring's weight over time (SVG, no chart library). */
@Component({
  selector: 'app-weight-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <figure class="wc" *ngIf="points.length >= 2; else few">
      <span class="wc__axis wc__axis--max">{{ maxLabel }}</span>
      <span class="wc__axis wc__axis--min">{{ minLabel }}</span>
      <div class="wc__plot">
        <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" preserveAspectRatio="none" role="img" [attr.aria-label]="ariaLabel">
          <line class="wc__grid" [attr.x1]="PAD_X" [attr.x2]="W - PAD_X" [attr.y1]="PAD_TOP" [attr.y2]="PAD_TOP" />
          <line class="wc__grid" [attr.x1]="PAD_X" [attr.x2]="W - PAD_X" [attr.y1]="H - PAD_BOTTOM" [attr.y2]="H - PAD_BOTTOM" />
          <path class="wc__area" [attr.d]="area" />
          <path class="wc__line" [attr.d]="line" vector-effect="non-scaling-stroke" />
        </svg>
        <!-- Dots in HTML so they keep their shape when the SVG stretches -->
        <span *ngFor="let p of points; let last = last" class="wc__dot" [class.wc__dot--last]="last"
              [style.left.%]="(p.x / W) * 100" [style.top.%]="(p.y / H) * 100" [title]="p.label"></span>
      </div>
      <figcaption class="wc__range">
        <span>{{ firstDate }}</span>
        <span>{{ lastDate }}</span>
      </figcaption>
    </figure>
    <ng-template #few>
      <p class="wc__empty">The chart appears after the second weighing.</p>
    </ng-template>
  `,
  styles: [`
    :host { display: block; }
    .wc { position: relative; margin: 0; padding-left: 3.5rem; }
    .wc__plot { position: relative; }
    svg { display: block; width: 100%; height: 132px; overflow: visible; }
    .wc__grid { stroke: var(--n-200); stroke-width: 1; stroke-dasharray: 3 4; vector-effect: non-scaling-stroke; }
    .wc__line { fill: none; stroke: var(--pine); stroke-width: 2.25; stroke-linejoin: round; stroke-linecap: round; }
    .wc__area { fill: var(--pine-softer); }
    .wc__dot {
      position: absolute; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px;
      border-radius: 50%; background: var(--cream); border: 2px solid var(--pine);
    }
    .wc__dot--last { width: 10px; height: 10px; margin: -5px 0 0 -5px; background: var(--pine); }
    .wc__axis {
      position: absolute; left: 0; width: 3.25rem; text-align: right; padding-right: 0.375rem; box-sizing: border-box;
      color: var(--stone); font-size: 0.6875rem; font-variant-numeric: tabular-nums; line-height: 1;
    }
    .wc__axis--max { top: 8px; transform: translateY(-50%); }
    .wc__axis--min { top: 124px; transform: translateY(-50%); }
    .wc__range {
      display: flex; justify-content: space-between; margin-top: 0.375rem;
      font-size: 0.6875rem; color: var(--stone);
    }
    .wc__empty { margin: 0; padding: 0.75rem; border-radius: 10px; background: var(--n-50); color: var(--stone); font-size: 0.8125rem; text-align: center; }
  `],
})
export class WeightChartComponent implements OnChanges {
  /** Oldest first. */
  @Input() data: WeightPoint[] = [];
  @Input() unit: WeightUnit = DEFAULT_WEIGHT_UNIT;

  readonly W = 300;
  readonly H = 132;
  readonly PAD_X = 6;
  readonly PAD_TOP = 8;
  readonly PAD_BOTTOM = 8;

  points: ChartPoint[] = [];
  line = '';
  area = '';
  maxLabel = '';
  minLabel = '';
  firstDate = '';
  lastDate = '';
  ariaLabel = '';

  ngOnChanges(): void {
    const data = this.data || [];
    this.points = [];
    if (data.length < 2) return;

    const grams = data.map(d => d.grams);
    const times = data.map(d => new Date(d.date).getTime());
    const min = Math.min(...grams);
    const max = Math.max(...grams);
    const span = max - min || 1;
    const t0 = times[0];
    const tSpan = times[times.length - 1] - t0 || 1;
    const innerW = this.W - this.PAD_X * 2;
    const innerH = this.H - this.PAD_TOP - this.PAD_BOTTOM;

    this.points = data.map((d, i) => ({
      x: this.PAD_X + ((times[i] - t0) / tSpan) * innerW,
      y: this.PAD_TOP + (1 - (d.grams - min) / span) * innerH,
      label: `${formatDate(d.date)}: ${formatWeight(d.grams, this.unit)}`,
    }));
    this.line = this.points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const last = this.points[this.points.length - 1];
    this.area = `${this.line} L${last.x.toFixed(1)},${this.H - this.PAD_BOTTOM} L${this.points[0].x.toFixed(1)},${this.H - this.PAD_BOTTOM} Z`;
    this.maxLabel = formatWeight(max, this.unit);
    this.minLabel = formatWeight(min, this.unit);
    this.firstDate = formatDate(data[0].date);
    this.lastDate = formatDate(data[data.length - 1].date);
    this.ariaLabel = `Weight from ${this.minLabel} to ${this.maxLabel}, ${this.firstDate} to ${this.lastDate}`;
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
