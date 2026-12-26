import { Injectable, computed, signal } from '@angular/core';
import { DEFAULT_WEIGHT_UNIT, WEIGHT_UNIT_STORAGE_KEY, WeightUnit, isWeightUnit } from '../models/offspring-weight';
import { PetWeightUnit, toPetWeightUnit } from '../utils/pet-weight';

/**
 * The weight unit the breeder last picked (pounds until then), remembered in this browser.
 * One choice for the litter weight log and for pets. Pets are weighed in lb or kg only,
 * so grams in the log mean kg for pets, and ounces mean lb.
 */
@Injectable({ providedIn: 'root' })
export class WeightUnitService {
  private readonly current = signal<WeightUnit>(this.stored());

  readonly unit = this.current.asReadonly();
  readonly petUnit = computed<PetWeightUnit>(() => toPetWeightUnit(this.current()));

  set(unit: WeightUnit): void {
    this.current.set(unit);
    localStorage.setItem(WEIGHT_UNIT_STORAGE_KEY, unit);
  }

  /** Keeps the log in grams or ounces when the pet unit already matches that system. */
  setForPets(unit: PetWeightUnit): void {
    if (unit !== this.petUnit()) this.set(unit);
  }

  private stored(): WeightUnit {
    const saved = localStorage.getItem(WEIGHT_UNIT_STORAGE_KEY);
    return isWeightUnit(saved) ? saved : DEFAULT_WEIGHT_UNIT;
  }
}
