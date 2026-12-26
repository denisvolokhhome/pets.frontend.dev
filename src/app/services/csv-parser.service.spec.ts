import { CSV_HEADERS, CsvParserService } from './csv-parser.service';

describe('CsvParserService weight', () => {
  const parse = async (weight: string) => {
    const file = new File([`${CSV_HEADERS.join(',')}\nMax,,,,"${weight}",,,,,,,\n`], 'pets.csv');
    return (await new CsvParserService().parseFile(file)).rows[0];
  };

  it('reads plain numbers, with a decimal point or comma', async () => {
    expect((await parse('25.5')).weight).toBe(25.5);
    expect((await parse('25,5')).weight).toBe(25.5);
    const empty = await parse('');
    expect([empty.weight, empty.isValid]).toEqual([undefined, true]);
  });

  it('refuses a number with a unit instead of dropping the unit', async () => {
    const row = await parse('25.5 kg');
    expect(row.isValid).toBeFalse();
    expect(row.weight).toBeUndefined();
    expect(row.errors[0]).toContain('without a unit');
  });
});
