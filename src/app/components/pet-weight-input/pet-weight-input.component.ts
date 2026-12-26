import { ChangeDetectorRef, Component, Input, effect, forwardRef, inject, untracked } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { weightInputError } from '../../models/offspring-weight';
import { WeightUnitService } from '../../services/weight-unit.service';
import { PET_WEIGHT_UNITS, PetWeightUnit, parsePetWeight, petWeightText } from '../../utils/pet-weight';

/**
 * Weight field of the Add / Edit Pet forms. The form control holds kilograms, as the API
 * stores them; the text is in the breeder's unit. Switching the unit converts the text and
 * never changes the weight, so opening and saving a pet can't drift its stored value.
 */
@Component({
  selector: 'app-pet-weight-input',
  standalone: true,
  templateUrl: './pet-weight-input.component.html',
  styleUrls: ['./pet-weight-input.component.css'],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PetWeightInputComponent), multi: true }],
})
export class PetWeightInputComponent implements ControlValueAccessor {
  /** Id of the text input, for the field's <label for>. */
  @Input() inputId = 'weight';

  readonly units = PET_WEIGHT_UNITS;
  private readonly weightUnit = inject(WeightUnitService);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly unit = this.weightUnit.petUnit;

  text = '';
  error: string | null = null;
  private kg: number | null = null;
  private onChange: (kg: number | null) => void = () => {};
  onTouched: () => void = () => {};

  constructor() {
    // The unit may also be switched in another field that is on the page
    effect(() => {
      const unit = this.unit();
      untracked(() => this.showIn(unit));
    });
  }

  writeValue(kg: number | null): void {
    this.kg = kg;
    this.error = null;
    this.text = petWeightText(kg, this.unit());
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (kg: number | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }

  onInput(text: string): void {
    this.text = text;
    this.read(this.unit());
  }

  setUnit(unit: string): void {
    this.weightUnit.setForPets(unit as PetWeightUnit);
  }

  private showIn(unit: PetWeightUnit): void {
    // Text that is no weight yet ("200" kg is too heavy) can't be converted: read it again in the new unit
    if (this.error) this.read(unit);
    else this.text = petWeightText(this.kg, unit);
  }

  private read(unit: PetWeightUnit): void {
    this.error = weightInputError(this.text, unit);
    this.kg = this.error ? null : parsePetWeight(this.text, unit);
    this.onChange(this.kg);
  }
}
