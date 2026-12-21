import {
  BOY_NAMES,
  BOY_SECOND_NAMES,
  GIRL_NAMES,
  GIRL_SECOND_NAMES,
  suggestPetName,
} from './pet-names';

/** Replays the given numbers, then repeats the last one. */
function sequence(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

describe('suggestPetName', () => {
  it('keeps boy and girl names apart, without duplicates', () => {
    const boys = new Set(BOY_NAMES);
    const girls = new Set(GIRL_NAMES);
    expect(boys.size).toBe(BOY_NAMES.length);
    expect(girls.size).toBe(GIRL_NAMES.length);
    expect(BOY_NAMES.filter(n => girls.has(n))).toEqual([]);
    expect(boys.size + girls.size).toBeGreaterThan(250);
  });

  it('gives boys a boy name and girls a girl name', () => {
    for (let i = 0; i < 200; i++) {
      const boy = suggestPetName('Male');
      const girl = suggestPetName('Female');
      const [boyFirst, boySecond] = boy.split(' ');
      const [girlFirst, girlSecond] = girl.split(' ');
      expect(boySecond ? BOY_SECOND_NAMES.includes(boySecond) : BOY_NAMES.includes(boyFirst)).withContext(boy).toBeTrue();
      expect(girlSecond ? GIRL_SECOND_NAMES.includes(girlSecond) : GIRL_NAMES.includes(girlFirst)).withContext(girl).toBeTrue();
      expect(GIRL_NAMES.includes(boyFirst)).withContext(boy).toBeFalse();
      expect(BOY_NAMES.includes(girlFirst)).withContext(girl).toBeFalse();
    }
  });

  it('sometimes makes a double name', () => {
    // first draw < 0.25 → double name; then first and second parts
    expect(suggestPetName('Female', null, sequence(0.1, 0, 0))).toBe('Rosie Mae');
    expect(suggestPetName('Male', null, sequence(0.1, 0, 0))).toBe('Billy Joe');
    expect(suggestPetName('Male', null, sequence(0.9, 0))).toBe(BOY_NAMES[0]);
  });

  it('never repeats the current name', () => {
    const random = sequence(0.9, 0, 0.9, 0, 0.9, 0.5);
    const name = suggestPetName('Male', BOY_NAMES[0], random);
    expect(name).not.toBe(BOY_NAMES[0]);
  });
});
