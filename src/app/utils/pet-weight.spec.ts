import { formatPetWeight, parsePetWeight, petWeightText, petWeightToKg, toPetWeightUnit } from './pet-weight';

describe('pet weight', () => {
  it('stored kilograms are converted, not relabelled', () => {
    expect(formatPetWeight(25.5, 'lb')).toBe('56.22 lb');
    expect(formatPetWeight(25.5, 'kg')).toBe('25.5 kg');
    expect(petWeightText(25.5, 'lb')).toBe('56.22');
    expect(petWeightText(null, 'lb')).toBe('');
  });

  it('pounds typed with up to two decimals read back the same after a save', () => {
    for (let hundredths = 1; hundredths <= 33000; hundredths += 7) {
      const typed = String(hundredths / 100);
      expect(petWeightText(parsePetWeight(typed, 'lb'), 'lb')).toBe(typed);
    }
  });

  it('kilograms are stored without float noise', () => {
    expect(petWeightToKg(8.2, 'kg')).toBe(8.2);
    expect(petWeightToKg(55, 'lb')).toBe(24.94758);
  });

  it('reads a decimal comma; empty and non-numbers are no weight', () => {
    expect(parsePetWeight('25,5', 'kg')).toBe(25.5);
    expect(parsePetWeight('', 'lb')).toBeNull();
    expect(parsePetWeight('heavy', 'lb')).toBeNull();
  });

  it('maps the weight log units to the pet units', () => {
    expect((['g', 'kg', 'oz', 'lb'] as const).map(toPetWeightUnit)).toEqual(['kg', 'kg', 'lb', 'lb']);
  });
});
