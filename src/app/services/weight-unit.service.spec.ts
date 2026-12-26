import { WeightUnitService } from './weight-unit.service';

describe('WeightUnitService', () => {
  const KEY = 'weight_log_unit';
  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => localStorage.removeItem(KEY));

  it('is pounds until the breeder picks a unit, then remembers it', () => {
    const service = new WeightUnitService();
    expect([service.unit(), service.petUnit()]).toEqual(['lb', 'lb']);
    service.setForPets('kg');
    expect(localStorage.getItem(KEY)).toBe('kg');
    expect(new WeightUnitService().petUnit()).toBe('kg');
  });

  it('ignores an unknown stored value', () => {
    localStorage.setItem(KEY, 'stone');
    expect(new WeightUnitService().unit()).toBe('lb');
  });

  it('picking the pet unit already in use keeps the log in grams', () => {
    localStorage.setItem(KEY, 'g');
    const service = new WeightUnitService();
    expect(service.petUnit()).toBe('kg');
    service.setForPets('kg');
    expect(service.unit()).toBe('g');
    service.setForPets('lb');
    expect(service.unit()).toBe('lb');
  });
});
