import { ChangeDetectorRef, Component, ElementRef, HostListener, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { PageHeaderComponent } from '../page-header/page-header.component';
import { WeightChartComponent } from './weight-chart.component';
import { OffspringWeightService } from '../../services/offspring-weight.service';
import { DataService } from '../../services/data.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../services/confirm.service';
import { formatDisplayDate, offspringDisplayName } from '../../utils/format-utils';
import {
  LitterWeightLog,
  LitterWeightOffspring,
  OffspringWeightHistory,
  Weighing,
  WeightEntry,
  WeightUnit,
  WEIGHT_UNITS,
  WEIGHT_UNIT_STORAGE_KEY,
  DEFAULT_WEIGHT_UNIT,
  INACTIVE_OFFSPRING_STATUSES,
  MAX_ENTRIES_PER_WEIGHING,
  WeightPoint,
  isTooFarInFuture,
  previousGrams,
  toWeightPoints,
  ageInDays,
  deltaTone,
  formatPercent,
  formatWeight,
  formatWeightDelta,
  fromDateTimeLocal,
  isWeightUnit,
  parseWeightInput,
  toDateTimeLocal,
  toGrams,
  weightDelta,
  weightInputError,
} from '../../models/offspring-weight';

const UNIT_STORAGE_KEY = WEIGHT_UNIT_STORAGE_KEY;
const INACTIVE_STATUSES = INACTIVE_OFFSPRING_STATUSES;

interface EntryDraft {
  entry: WeightEntry;
  weight: string;
  /** The weighing's unit; one weighing has one unit, so it is shown, not edited. */
  readonly unit: WeightUnit;
  note: string;
}

interface WeighingDraft {
  weighing: Weighing;
  measuredAt: string;
}

/**
 * Litter weight log: weigh every puppy in one pass, see each one's change since the
 * previous weighing, browse the history and fix or delete entries.
 */
@Component({
  selector: 'app-weight-log',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent, WeightChartComponent],
  templateUrl: './weight-log.component.html',
  styleUrls: ['./weight-log.component.css'],
})
export class WeightLogComponent implements OnInit, OnDestroy {
  readonly units = WEIGHT_UNITS;

  breedingId = '';
  breedingTitle: string | null = null;
  log: LitterWeightLog | null = null;
  isLoading = true;
  loadError: string | null = null;

  unit: WeightUnit = DEFAULT_WEIGHT_UNIT;
  measuredAt = toDateTimeLocal(new Date());
  private measuredAtDefault = this.measuredAt;
  values: Record<string, string> = {};
  notes: Record<string, string> = {};
  noteOpen: Record<string, boolean> = {};
  showInactive = false;
  isSaving = false;
  submitted = false;
  /** Weighing just saved: its rows show "saved" and its history group is highlighted. */
  lastSavedWeighingId: string | null = null;

  // Dialogs
  historyFor: LitterWeightOffspring | null = null;
  history: OffspringWeightHistory | null = null;
  historyGrams: WeightPoint[] = [];
  historyNewestFirst: WeightEntry[] = [];
  historyLoading = false;
  entryDraft: EntryDraft | null = null;
  weighingDraft: WeighingDraft | null = null;
  isDialogBusy = false;

  /** Grams per offspring, oldest first (sparklines). */
  private series: Record<string, number[]> = {};
  /** Timed weights per offspring, oldest first (live preview against the right weighing). */
  private timeline: Record<string, { time: number; grams: number }[]> = {};
  private subs = new Subscription();
  private destroy$ = new Subject<void>();
  private loadSeq = 0;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private weights: OffspringWeightService,
    private dataService: DataService,
    private toast: ToastService,
    private confirm: ConfirmService,
    private cdr: ChangeDetectorRef,
    private host: ElementRef<HTMLElement>,
  ) {
    const saved = localStorage.getItem(UNIT_STORAGE_KEY);
    if (isWeightUnit(saved)) this.unit = saved;
  }

  ngOnInit(): void {
    this.subs.add(
      this.route.paramMap.subscribe(params => {
        this.breedingId = params.get('id') || '';
        // Litters have integer ids; anything else never reaches the API.
        if (!/^[1-9]\d*$/.test(this.breedingId)) {
          this.isLoading = false;
          this.loadError = 'This litter was not found.';
          return;
        }
        this.load(true);
        this.loadBreedingTitle();
      }),
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ── Loading ─────────────────────────────────────────────

  load(first = false): void {
    if (first) this.isLoading = true;
    const seq = ++this.loadSeq;
    this.weights.getLitterLog(this.breedingId).pipe(takeUntil(this.destroy$)).subscribe({
      next: log => {
        if (seq !== this.loadSeq) return;
        this.log = log;
        this.series = buildSeries(log.weighings);
        this.timeline = buildTimeline(log.weighings);
        this.isLoading = false;
        this.loadError = null;
        this.cdr.detectChanges();
        if (first) this.openHistoryFromQuery();
      },
      error: err => {
        this.isLoading = false;
        this.loadError = err?.status === 404 ? 'This litter was not found.' : err?.message || 'Could not load the weight log.';
        this.cdr.detectChanges();
      },
    });
  }

  private loadBreedingTitle(): void {
    this.dataService.getBreeding(this.breedingId).pipe(takeUntil(this.destroy$)).subscribe({
      next: breeding => {
        const parents = (breeding?.parent_pets || []).map((p: any) => p.name).filter(Boolean);
        this.breedingTitle = breeding?.description || (parents.length ? parents.join(' × ') : null);
        this.cdr.detectChanges();
      },
      error: () => {},
    });
  }

  /** `?offspring=<id>` (from the offspring page) opens that puppy's history. */
  private openHistoryFromQuery(): void {
    const id = this.route.snapshot.queryParamMap.get('offspring');
    const puppy = id ? this.log?.offspring.find(o => o.offspring_id === id) : null;
    if (!puppy) return;
    if (INACTIVE_STATUSES.includes(puppy.status || '')) this.showInactive = true;
    this.openHistory(puppy);
  }

  // ── Rows ────────────────────────────────────────────────

  get rows(): LitterWeightOffspring[] {
    const all = this.log?.offspring || [];
    return this.showInactive ? all : all.filter(o => !INACTIVE_STATUSES.includes(o.status || ''));
  }

  get inactiveCount(): number {
    return (this.log?.offspring || []).filter(o => INACTIVE_STATUSES.includes(o.status || '')).length;
  }

  get enteredCount(): number {
    return this.rows.filter(o => parseWeightInput(this.values[o.offspring_id]) !== null).length;
  }

  get hasInvalid(): boolean {
    return this.rows.some(o => this.inputError(o) !== null);
  }

  get isDirty(): boolean {
    return this.rows.some(o => (this.values[o.offspring_id] || '').trim() !== '');
  }

  name(o: { name?: string | null; offspring_name?: string | null }): string {
    return offspringDisplayName(o.name ?? o.offspring_name ?? null);
  }

  age(o: LitterWeightOffspring): string {
    const days = ageInDays(o.date_of_birth);
    if (days === null) return '';
    return days < 1 ? 'born today' : `day ${days}`;
  }

  inputError(o: LitterWeightOffspring): string | null {
    return weightInputError(this.values[o.offspring_id], this.unit);
  }

  /** Change shown in a row: live preview while typing, else the latest saved change. */
  rowChange(o: LitterWeightOffspring): { grams: number; percent: number | null; kind: 'preview' | 'saved' } | null {
    const typed = parseWeightInput(this.values[o.offspring_id]);
    if (typed !== null) {
      if (this.inputError(o)) return null;
      const delta = weightDelta(toGrams(typed, this.unit), this.previousFor(o));
      return delta ? { ...delta, kind: 'preview' } : null;
    }
    const latest = o.latest;
    if (!latest || latest.delta_grams === null || latest.delta_grams === undefined) return null;
    return { grams: latest.delta_grams, percent: latest.delta_percent, kind: 'saved' };
  }

  isFirstWeighing(o: LitterWeightOffspring): boolean {
    return parseWeightInput(this.values[o.offspring_id]) !== null && !this.inputError(o) && this.previousFor(o) === null;
  }

  /** Weight the new entry will be compared with: the last one before "Weighed at" (as the API does). */
  private previousFor(o: LitterWeightOffspring): number | null {
    const at = (this.measuredAt === this.measuredAtDefault ? new Date() : fromDateTimeLocal(this.measuredAt)) ?? new Date();
    return previousGrams(this.timeline[o.offspring_id] || [], at.getTime());
  }

  /** Hiding sold/archived rows drops what was typed in them, so nothing is saved unseen. */
  toggleInactive(): void {
    this.showInactive = !this.showInactive;
    if (this.showInactive) return;
    for (const o of this.log?.offspring || []) {
      if (!INACTIVE_STATUSES.includes(o.status || '')) continue;
      delete this.values[o.offspring_id];
      delete this.notes[o.offspring_id];
      delete this.noteOpen[o.offspring_id];
    }
  }

  sparkline(o: LitterWeightOffspring): string | null {
    const points = this.series[o.offspring_id] || [];
    return points.length >= 2 ? sparklinePath(points, 56, 18) : null;
  }

  justSaved(o: LitterWeightOffspring): boolean {
    return !!this.lastSavedWeighingId && o.latest?.weighing_id === this.lastSavedWeighingId && !this.values[o.offspring_id];
  }

  toggleNote(o: LitterWeightOffspring, index: number): void {
    this.noteOpen[o.offspring_id] = !this.noteOpen[o.offspring_id];
    if (this.noteOpen[o.offspring_id]) this.focus(`#wl-note-${index}`);
  }

  // ── Keyboard flow ───────────────────────────────────────

  /** Enter moves to the next puppy; on the last one it saves. */
  onEnter(event: Event, index: number): void {
    event.preventDefault();
    if (index < this.rows.length - 1) {
      this.focus(`#wl-weight-${index + 1}`, true);
    } else {
      this.save();
    }
  }

  /** Focus now when the element exists (no keystroke lost), else after the next render. */
  private focus(selector: string, select = false): void {
    const run = () => {
      const el = this.host.nativeElement.querySelector<HTMLInputElement>(selector);
      if (!el) return false;
      el.focus({ preventScroll: true });
      this.revealElement(el);
      if (select) el.select();
      return true;
    };
    if (!run()) setTimeout(run);
  }

  /** Tab or tap into a field: keep it clear of the sticky Save bar. */
  reveal(event: FocusEvent): void {
    this.revealElement(event.target as HTMLElement);
  }

  private revealElement(el: HTMLElement): void {
    const footer = this.host.nativeElement.querySelector<HTMLElement>('.wl-entry__footer');
    if (!footer || !el.getBoundingClientRect) return;
    const field = el.getBoundingClientRect();
    if (field.bottom > footer.getBoundingClientRect().top || field.top < 0) {
      el.scrollIntoView?.({ block: 'nearest' }); // honours scroll-margin (sticky header, Save bar, tab bar)
    }
  }

  setUnit(unit: WeightUnit): void {
    this.unit = unit;
    localStorage.setItem(UNIT_STORAGE_KEY, unit);
  }

  // ── Save ────────────────────────────────────────────────

  save(): void {
    if (this.isSaving) return;
    this.submitted = true;
    const rows = this.rows;
    const invalidIndex = rows.findIndex(o => this.inputError(o) !== null);
    if (invalidIndex >= 0) {
      this.toast.error('Fix the highlighted weights first.', 'Check the weights');
      this.focus(`#wl-weight-${invalidIndex}`, true);
      return;
    }
    const entries = rows
      .map(o => ({ o, value: parseWeightInput(this.values[o.offspring_id]) }))
      .filter(({ value }) => value !== null)
      .map(({ o, value }) => {
        const note = (this.notes[o.offspring_id] || '').trim();
        return { offspring_id: o.offspring_id, weight: value as number, ...(note ? { note } : {}) };
      });
    if (!entries.length) {
      this.toast.warning('Enter at least one weight.', 'Nothing to save');
      this.focus('#wl-weight-0');
      return;
    }
    if (entries.length > MAX_ENTRIES_PER_WEIGHING) {
      this.toast.error(`Save at most ${MAX_ENTRIES_PER_WEIGHING} weights at a time.`, 'Too many weights');
      return;
    }
    const when = this.measuredAt === this.measuredAtDefault ? new Date() : fromDateTimeLocal(this.measuredAt);
    if (!when) {
      this.toast.error('Pick when the litter was weighed.', 'Check the date');
      return;
    }
    if (isTooFarInFuture(when)) {
      this.toast.error('The weighing time cannot be in the future.', 'Check the date');
      return;
    }

    this.isSaving = true;
    this.weights
      .createWeighing(this.breedingId, { measured_at: when.toISOString(), unit: this.unit, entries })
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: weighing => {
          this.isSaving = false;
          this.submitted = false;
          this.lastSavedWeighingId = weighing.weighing_id;
          for (const e of entries) {
            delete this.values[e.offspring_id];
            delete this.notes[e.offspring_id];
            delete this.noteOpen[e.offspring_id];
          }
          this.measuredAt = this.measuredAtDefault = toDateTimeLocal(new Date());
          const losses = weighing.entries.filter(e => deltaTone(e.delta_grams) === 'loss').length;
          this.toast.success(
            losses
              ? `${weighing.entries.length} weighed. ${losses} lost weight since last time.`
              : `${weighing.entries.length} weighed.`,
            'Weighing saved',
          );
          this.load();
        },
        error: err => {
          this.isSaving = false;
          this.toast.error(err?.message || 'Could not save the weighing.', 'Not saved');
          this.cdr.detectChanges();
        },
      });
  }

  clearInputs(): void {
    this.values = {};
    this.notes = {};
    this.noteOpen = {};
    this.submitted = false;
  }

  // ── History dialog ──────────────────────────────────────

  openHistory(o: LitterWeightOffspring): void {
    this.historyFor = o;
    this.history = null;
    this.historyLoading = true;
    this.weights.getOffspringHistory(o.offspring_id).pipe(takeUntil(this.destroy$)).subscribe({
      next: history => {
        if (this.historyFor?.offspring_id !== o.offspring_id) return; // another puppy opened meanwhile
        this.history = history;
        this.historyGrams = toWeightPoints(history.entries);
        this.historyNewestFirst = [...history.entries].reverse();
        this.historyLoading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        if (this.historyFor?.offspring_id !== o.offspring_id) return;
        this.historyLoading = false;
        this.toast.error(err?.message || 'Could not load the history.', 'Error');
        this.cdr.detectChanges();
      },
    });
  }

  closeHistory(): void {
    this.historyFor = null;
    this.history = null;
    if (this.route.snapshot.queryParamMap.has('offspring')) {
      this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }
  }

  // ── Edit one entry ──────────────────────────────────────

  editEntry(entry: WeightEntry): void {
    this.entryDraft = { entry, weight: String(entry.weight), unit: entry.unit, note: entry.note || '' };
    this.focus('#wl-edit-weight', true);
  }

  get entryDraftError(): string | null {
    if (!this.entryDraft) return null;
    if (parseWeightInput(this.entryDraft.weight) === null) return 'Enter a weight';
    return weightInputError(this.entryDraft.weight, this.entryDraft.unit);
  }

  saveEntry(): void {
    const draft = this.entryDraft;
    if (!draft || this.isDialogBusy || this.entryDraftError) return;
    this.isDialogBusy = true;
    this.weights
      .updateEntry(draft.entry.id, {
        weight: parseWeightInput(draft.weight) as number,
        note: draft.note.trim(),
      })
      .pipe(takeUntil(this.destroy$)).subscribe({
        next: () => {
          this.isDialogBusy = false;
          this.entryDraft = null;
          this.afterChange();
        },
        error: err => this.dialogError(err, 'Could not save the entry.'),
      });
  }

  async deleteEntry(entry: WeightEntry): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Delete this entry?',
      message: `${this.name(entry)}: ${formatWeight(entry.weight_grams, this.unit)} on ${this.formatWhen(entry.measured_at)}. The next weighing's change will be recalculated.`,
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    this.isDialogBusy = true;
    this.weights.deleteEntry(entry.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.isDialogBusy = false;
        this.entryDraft = null;
        this.afterChange();
      },
      error: err => this.dialogError(err, 'Could not delete the entry.'),
    });
  }

  // ── Edit / delete a whole weighing ──────────────────────

  editWeighing(weighing: Weighing): void {
    this.weighingDraft = { weighing, measuredAt: toDateTimeLocal(new Date(weighing.measured_at)) };
    this.focus('#wl-edit-time');
  }

  saveWeighing(): void {
    const draft = this.weighingDraft;
    if (!draft || this.isDialogBusy) return;
    const when = fromDateTimeLocal(draft.measuredAt);
    if (!when) {
      this.toast.error('Pick a date and time.', 'Check the date');
      return;
    }
    if (isTooFarInFuture(when)) {
      this.toast.error('The weighing time cannot be in the future.', 'Check the date');
      return;
    }
    this.isDialogBusy = true;
    this.weights.updateWeighing(this.breedingId, draft.weighing.weighing_id, when.toISOString()).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.isDialogBusy = false;
        this.weighingDraft = null;
        this.afterChange();
      },
      error: err => this.dialogError(err, 'Could not move the weighing.'),
    });
  }

  async deleteWeighing(weighing: Weighing): Promise<void> {
    const n = weighing.entries.length;
    const ok = await this.confirm.confirm({
      title: 'Delete this weighing?',
      message: `All ${n} ${n === 1 ? 'entry' : 'entries'} from ${this.formatWhen(weighing.measured_at)} will be deleted.`,
      confirmText: 'Delete weighing',
      danger: true,
    });
    if (!ok || this.isDialogBusy) return;
    this.isDialogBusy = true;
    this.weights.deleteWeighing(this.breedingId, weighing.weighing_id).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.isDialogBusy = false;
        this.weighingDraft = null;
        if (this.lastSavedWeighingId === weighing.weighing_id) this.lastSavedWeighingId = null;
        this.afterChange();
      },
      error: err => this.dialogError(err, 'Could not delete the weighing.'),
    });
  }

  private afterChange(): void {
    this.load();
    if (this.historyFor) this.openHistory(this.historyFor);
  }

  private dialogError(err: any, fallback: string): void {
    this.isDialogBusy = false;
    this.toast.error(err?.message || fallback, 'Error');
    this.cdr.detectChanges();
  }

  closeDialogs(): void {
    if (this.entryDraft) this.entryDraft = null;
    else if (this.weighingDraft) this.weighingDraft = null;
    else if (this.historyFor) this.closeHistory();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm.isOpen) return;
    this.closeDialogs();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.isDirty) event.preventDefault();
  }

  goBack(): void {
    this.router.navigate(['/breeding', this.breedingId]);
  }

  // ── Formatting ──────────────────────────────────────────

  weight(grams: number | null | undefined): string {
    return formatWeight(grams, this.unit);
  }

  delta(grams: number | null | undefined): string {
    return formatWeightDelta(grams, this.unit);
  }

  percent(value: number | null | undefined): string {
    return formatPercent(value);
  }

  tone(grams: number | null | undefined): string {
    return deltaTone(grams);
  }

  formatWhen(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `${this.formatDay(value)}, ${time}`;
  }

  /** "Today", "Yesterday" or "Dec 18, 2026". */
  formatDay(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return formatDisplayDate(date);
  }

  trackById = (_: number, o: LitterWeightOffspring) => o.offspring_id;
  trackWeighing = (_: number, w: Weighing) => w.weighing_id;
  trackEntry = (_: number, e: WeightEntry) => e.id;
}

/** Per-offspring gram series, oldest first, from weighings listed newest first. */
export function buildSeries(weighings: Weighing[]): Record<string, number[]> {
  const series: Record<string, number[]> = {};
  for (const weighing of [...weighings].reverse()) {
    for (const entry of weighing.entries) {
      (series[entry.offspring_id] ||= []).push(entry.weight_grams);
    }
  }
  return series;
}

/** Per-offspring timed weights, oldest first, from weighings listed newest first. */
export function buildTimeline(weighings: Weighing[]): Record<string, { time: number; grams: number }[]> {
  const timeline: Record<string, { time: number; grams: number }[]> = {};
  for (const weighing of weighings) {
    for (const entry of weighing.entries) {
      (timeline[entry.offspring_id] ||= []).push({ time: new Date(entry.measured_at).getTime(), grams: entry.weight_grams });
    }
  }
  for (const points of Object.values(timeline)) points.sort((a, b) => a.time - b.time);
  return timeline;
}

/** SVG path for a tiny trend line. */
export function sparklinePath(points: number[], width: number, height: number): string {
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = width / (points.length - 1);
  return points
    .map((p, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(height - 1 - ((p - min) / span) * (height - 2)).toFixed(1)}`)
    .join(' ');
}
