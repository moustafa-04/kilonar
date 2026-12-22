import { type RawNutritionRecord, summarizeNutritionRecords } from '../nutrition-records';

const record = (day: number, over: Partial<RawNutritionRecord> = {}): RawNutritionRecord => ({
  startTime: `2026-11-0${day}T08:00:00.000Z`,
  name: null,
  mealType: 0,
  origin: 'com.cronometer.android',
  amounts: { energy: 500, protein: 30 },
  ...over,
});

describe('what the food app shares', () => {
  test('nothing at all', () => {
    expect(summarizeNutritionRecords([]).detail).toBe('none');
  });

  test('one record a day: totals only', () => {
    const s = summarizeNutritionRecords([record(1), record(2), record(3)]);
    expect(s).toMatchObject({ detail: 'perDay', records: 3, days: 3, named: 0 });
  });

  test('a named record for each food: it can be shown as is', () => {
    const foods = ['بيض', 'خبز', 'لبنة', 'دجاج', 'رز', 'تفاح'];
    const records = [1, 2].flatMap((day) =>
      foods.map((name, i) => record(day, { name, mealType: (i % 4) + 1, amounts: { energy: 200, sodium: 0.3, vitaminC: 0.01 } })),
    );
    const s = summarizeNutritionRecords(records);
    expect(s.detail).toBe('perFood');
    expect(s.named).toBe(12);
    expect(s.names).toEqual(foods);
    expect(s.meals).toEqual({ breakfast: 4, lunch: 4, dinner: 2, snack: 2, unknown: 0 });
    expect(s.nutrients.find((n) => n.key === 'sodium')?.records).toBe(12);
  });

  test('a few unnamed records a day: per meal', () => {
    const records = [1, 2].flatMap((day) => [1, 2, 3].map((mealType) => record(day, { mealType })));
    expect(summarizeNutritionRecords(records).detail).toBe('perMeal');
  });

  test('which nutrients come, most first, and from which app', () => {
    const s = summarizeNutritionRecords([
      record(1, { amounts: { energy: 1, sodium: 1 } }),
      record(1, { amounts: { energy: 1 }, origin: 'other.app' }),
    ]);
    expect(s.nutrients).toEqual([
      { key: 'energy', records: 2 },
      { key: 'sodium', records: 1 },
    ]);
    expect(s.apps).toEqual([
      { origin: 'com.cronometer.android', records: 1 },
      { origin: 'other.app', records: 1 },
    ]);
  });
});
