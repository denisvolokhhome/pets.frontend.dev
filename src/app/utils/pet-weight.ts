/**
 * Pet weight. The API stores a bare number with no unit, and that number is always
 * kilograms; the UI converts it to and from the unit the breeder picked.
 */
import { WeightUnit, formatWeight, fromGrams, parseWeightInput, roundForUnit, toGrams } from '../models/offspring-weight';

export type PetWeightUnit = Extract<WeightUnit, 'lb' | 'kg'>;

export const PET_WEIGHT_UNITS: PetWeightUnit[] = ['lb', 'kg'];

export function toPetWeightUnit(unit: WeightUnit): PetWeightUnit {
  return unit === 'g' || unit === 'kg' ? 'kg' : 'lb';
}

/** A weight in `unit` as the kilograms the API stores (to the milligram, without float noise). */
export function petWeightToKg(value: number, unit: PetWeightUnit): number {
  return Number((toGrams(value, unit) / 1000).toFixed(6));
}

/** "56.22 lb" for stored kilograms. */
export function formatPetWeight(kg: number, unit: PetWeightUnit): string {
  return formatWeight(kg * 1000, unit);
}

/** Stored kilograms as the text of an input in `unit`; empty when there is no weight. */
export function petWeightText(kg: number | null, unit: PetWeightUnit): string {
  return kg === null ? '' : String(roundForUnit(fromGrams(kg * 1000, unit), unit));
}

/** What the breeder typed as kilograms; null when it is empty or not a number. */
export function parsePetWeight(raw: string, unit: PetWeightUnit): number | null {
  const value = parseWeightInput(raw);
  return value === null || !Number.isFinite(value) ? null : petWeightToKg(value, unit);
}
