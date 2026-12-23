import {
  ageInDays,
  deltaTone,
  formatPercent,
  formatWeight,
  formatWeightDelta,
  fromGrams,
  isTooFarInFuture,
  previousGrams,
  parseWeightInput,
  toGrams,
  weightDelta,
  weightInputError,
} from './offspring-weight';

describe('offspring weight helpers', () => {
  it('converts units through grams', () => {
    expect(toGrams(1, 'kg')).toBe(1000);
    expect(toGrams(1, 'lb')).toBeCloseTo(453.592, 3);
    expect(fromGrams(28.349523125, 'oz')).toBeCloseTo(1, 9);
  });

  it('parses typed weights, accepting a decimal comma', () => {
    expect(parseWeightInput('')).toBeNull();
    expect(parseWeightInput('  ')).toBeNull();
    expect(parseWeightInput('16,5')).toBe(16.5);
    expect(parseWeightInput('450')).toBe(450);
    expect(parseWeightInput('4.5.1')).toBeNaN();
    expect(parseWeightInput('abc')).toBeNaN();
  });

  it('explains what is wrong with a weight', () => {
    expect(weightInputError('', 'g')).toBeNull();
    expect(weightInputError('450', 'g')).toBeNull();
    expect(weightInputError('x', 'g')).toBe('Enter a number');
    expect(weightInputError('0', 'g')).toBe('Must be more than 0');
    expect(weightInputError('1.2345', 'kg')).toBe('Up to 3 decimals');
    expect(weightInputError('200', 'kg')).toBe('Too heavy: check the unit');
  });

  it('formats weights and signed changes in the chosen unit', () => {
    expect(formatWeight(450, 'g')).toBe('450 g');
    expect(formatWeight(1250, 'kg')).toBe('1.25 kg');
    expect(formatWeight(430, 'oz')).toBe('15.2 oz');
    expect(formatWeight(null, 'g')).toBe('—');
    expect(formatWeightDelta(50, 'g')).toBe('+50 g');
    expect(formatWeightDelta(-19, 'g')).toBe('−19 g');
    expect(formatWeightDelta(0.2, 'g')).toBe('±0 g');
    // 2 g is a gain, but rounds to 0.00 lb: say "less than" instead of zero
    expect(formatWeightDelta(2, 'lb')).toBe('+<0.01 lb');
    expect(formatWeightDelta(-2, 'lb')).toBe('−<0.01 lb');
    expect(formatWeightDelta(0.2, 'lb')).toBe('±0 lb');
    expect(formatWeightDelta(137, 'lb')).toBe('+0.3 lb');
    expect(formatPercent(12.5)).toBe('+12.5%');
    expect(formatPercent(-5)).toBe('−5%');
    expect(formatPercent(null)).toBe('');
  });

  it('marks gain, loss and no change', () => {
    expect(deltaTone(10)).toBe('gain');
    expect(deltaTone(-1)).toBe('loss');
    expect(deltaTone(0)).toBe('flat');
    expect(deltaTone(null)).toBe('none');
  });

  it('computes the live change against the last weighing', () => {
    expect(weightDelta(450, 400)).toEqual({ grams: 50, percent: 12.5 });
    expect(weightDelta(361, 380)).toEqual({ grams: -19, percent: -5 });
    expect(weightDelta(450, null)).toBeNull();
  });

  it('counts the age in days from a date-only birth date', () => {
    expect(ageInDays('2026-12-01', new Date(2026, 11, 13, 22, 0))).toBe(12);
    expect(ageInDays('2026-12-20', new Date(2026, 11, 13))).toBeNull();
    expect(ageInDays(null)).toBeNull();
  });

  it('finds the weight measured just before a moment', () => {
    const points = [{ time: 100, grams: 400 }, { time: 200, grams: 430 }, { time: 300, grams: 468 }];
    expect(previousGrams(points, 250)).toBe(430);
    expect(previousGrams(points, 1000)).toBe(468);
    expect(previousGrams(points, 100)).toBeNull();
  });

  it('allows a weighing up to 10 minutes ahead', () => {
    const now = Date.UTC(2026, 11, 20, 12, 0);
    expect(isTooFarInFuture(new Date(now + 9 * 60_000), now)).toBeFalse();
    expect(isTooFarInFuture(new Date(now + 11 * 60_000), now)).toBeTrue();
  });
});
