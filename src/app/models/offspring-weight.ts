/**
 * Litter weight log: API shapes and the pure unit/delta helpers the screens share.
 * The backend compares weights in grams; the UI shows them in the breeder's chosen unit.
 */

export type WeightUnit = 'g' | 'kg' | 'oz' | 'lb';

export const WEIGHT_UNITS: WeightUnit[] = ['g', 'kg', 'oz', 'lb'];

/** localStorage key of the unit the breeder last picked (read and written by WeightUnitService). */
export const WEIGHT_UNIT_STORAGE_KEY = 'weight_log_unit';

/** Unit used until the breeder picks another one (a US app: pounds). */
export const DEFAULT_WEIGHT_UNIT: WeightUnit = 'lb';

/** Most entries the API accepts in one weighing. */
export const MAX_ENTRIES_PER_WEIGHING = 50;

/** Offspring statuses kept out of the weighing form unless the breeder asks for them. */
export const INACTIVE_OFFSPRING_STATUSES: readonly string[] = ['Sold', 'Archived'];

/** One point of a weight chart. */
export interface WeightPoint {
  date: string;
  grams: number;
}

export interface WeightEntry {
  id: string;
  weighing_id: string;
  offspring_id: string;
  offspring_name: string | null;
  weight: number;
  unit: WeightUnit;
  weight_grams: number;
  measured_at: string;
  note: string | null;
  previous_entry_id: string | null;
  previous_weight_grams: number | null;
  previous_measured_at: string | null;
  delta: number | null;
  delta_grams: number | null;
  delta_percent: number | null;
  created_by_id?: string | null;
  created_at?: string;
}

export interface Weighing {
  weighing_id: string;
  breeding_id: number;
  measured_at: string;
  entries: WeightEntry[];
}

export interface LitterWeightOffspring {
  offspring_id: string;
  name: string | null;
  gender: 'Male' | 'Female' | string;
  status: string | null;
  date_of_birth: string | null;
  latest: WeightEntry | null;
}

export interface LitterWeightLog {
  breeding_id: number;
  offspring: LitterWeightOffspring[];
  /** Newest first. */
  weighings: Weighing[];
}

export interface OffspringWeightHistory {
  offspring_id: string;
  breeding_id: number;
  name: string | null;
  /** Oldest first. */
  entries: WeightEntry[];
}

export interface WeighingEntryInput {
  offspring_id: string;
  weight: number;
  note?: string;
}

export interface WeighingCreate {
  measured_at?: string;
  unit?: WeightUnit;
  entries: WeighingEntryInput[];
}

/** Correct one entry. The unit belongs to the whole weighing and is not edited here. */
export interface WeightEntryUpdate {
  weight?: number;
  note?: string;
}

const GRAMS_PER: Record<WeightUnit, number> = {
  g: 1,
  kg: 1000,
  oz: 28.349523125,
  lb: 453.59237,
};

/** Decimal places that make sense when showing a value in each unit. */
const DECIMALS: Record<WeightUnit, number> = { g: 0, kg: 3, oz: 1, lb: 2 };

/** Upper bound the backend accepts (catches a mixed-up unit). */
export const MAX_WEIGHT_GRAMS = 150_000;

export function toGrams(value: number, unit: WeightUnit): number {
  return value * GRAMS_PER[unit];
}

export function fromGrams(grams: number, unit: WeightUnit): number {
  return grams / GRAMS_PER[unit];
}

export function isWeightUnit(value: unknown): value is WeightUnit {
  return typeof value === 'string' && (WEIGHT_UNITS as string[]).includes(value);
}

/**
 * Parse what the breeder typed: accepts a comma as decimal separator
 * (phone keypads in many locales), returns null for empty or invalid input.
 */
export function parseWeightInput(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().replace(',', '.');
  if (!text) return null;
  if (!/^\d*\.?\d*$/.test(text) || text === '.') return NaN;
  return Number(text);
}

/** Error text for what the breeder typed, or null when it is empty or can be saved. */
export function weightInputError(raw: string | number | null | undefined, unit: WeightUnit): string | null {
  const value = parseWeightInput(raw);
  if (value === null) return null;
  if (!Number.isFinite(value)) return 'Enter a number';
  if (value <= 0) return 'Must be more than 0';
  const decimals = String(raw).trim().replace(',', '.').split('.')[1] ?? '';
  if (decimals.length > 3) return 'Up to 3 decimals';
  if (toGrams(value, unit) > MAX_WEIGHT_GRAMS) return 'Too heavy: check the unit';
  return null;
}

/** Rounded to the decimals that make sense in this unit. */
export function roundForUnit(value: number, unit: WeightUnit): number {
  return round(value, DECIMALS[unit]);
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** "450 g", "1.25 lb": a gram value shown in the chosen unit. */
export function formatWeight(grams: number | null | undefined, unit: WeightUnit): string {
  if (grams === null || grams === undefined) return '—';
  const value = roundForUnit(fromGrams(grams, unit), unit);
  return `${value.toLocaleString('en-US', { maximumFractionDigits: DECIMALS[unit] })} ${unit}`;
}

/** "+50 g", "−19 g", "±0 g". */
export function formatWeightDelta(deltaGrams: number | null | undefined, unit: WeightUnit): string {
  if (deltaGrams === null || deltaGrams === undefined) return '—';
  const value = roundForUnit(fromGrams(deltaGrams, unit), unit);
  if (value === 0) {
    // A real change too small for the unit's decimals: don't call it zero next to a gain/loss colour
    if (deltaTone(deltaGrams) === 'flat') return `±0 ${unit}`;
    return `${deltaGrams > 0 ? '+' : '−'}<${(1 / 10 ** DECIMALS[unit]).toLocaleString('en-US')} ${unit}`;
  }
  const abs = Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: DECIMALS[unit] });
  return `${value > 0 ? '+' : '−'}${abs} ${unit}`;
}

/** "+12.5%", "−5%". */
export function formatPercent(percent: number | null | undefined): string {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return '';
  const value = round(percent, 1);
  if (value === 0) return '0%';
  return `${value > 0 ? '+' : '−'}${Math.abs(value)}%`;
}

export type DeltaTone = 'gain' | 'loss' | 'flat' | 'none';

export function deltaTone(deltaGrams: number | null | undefined): DeltaTone {
  if (deltaGrams === null || deltaGrams === undefined) return 'none';
  if (Math.abs(deltaGrams) < 0.5) return 'flat';
  return deltaGrams > 0 ? 'gain' : 'loss';
}

export interface WeightDelta {
  grams: number;
  percent: number | null;
}

/** Change from a previous gram weight to a new one (the live preview while typing). */
export function weightDelta(newGrams: number, previousGrams: number | null | undefined): WeightDelta | null {
  if (previousGrams === null || previousGrams === undefined) return null;
  const grams = newGrams - previousGrams;
  return { grams, percent: previousGrams > 0 ? round((grams / previousGrams) * 100, 1) : null };
}

export function toWeightPoints(entries: WeightEntry[]): WeightPoint[] {
  return entries.map(e => ({ date: e.measured_at, grams: e.weight_grams }));
}

/** The API refuses weighings more than 10 minutes in the future. */
export function isTooFarInFuture(date: Date, now = Date.now()): boolean {
  return date.getTime() > now + 10 * 60_000;
}

/** Last gram weight measured strictly before `at`, from points sorted oldest first. */
export function previousGrams(points: { time: number; grams: number }[], at: number): number | null {
  let found: number | null = null;
  for (const p of points) {
    if (p.time < at) found = p.grams;
    else break;
  }
  return found;
}

/** Value for an <input type="datetime-local"> in the browser's timezone. */
export function toDateTimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Parse a datetime-local value as local time; null when empty or invalid. */
export function fromDateTimeLocal(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

/** Age in days on a given moment ("day 12"), from a date-only birth date. */
export function ageInDays(dateOfBirth: string | null | undefined, at: Date = new Date()): number | null {
  if (!dateOfBirth) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateOfBirth);
  if (!m) return null;
  const birth = new Date(+m[1], +m[2] - 1, +m[3]);
  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const days = Math.round((day.getTime() - birth.getTime()) / 86_400_000);
  return days >= 0 ? days : null;
}
