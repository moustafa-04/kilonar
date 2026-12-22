import { fatCut, foodKey, foodTotals, type ParetoFood, paretoRanking, topThreeShare } from '../food-pareto';

const food = (date: string, name: string | null, kcal: number, macros: { p?: number; c?: number; f?: number } = {}): ParetoFood => ({
  date,
  name,
  kcal,
  proteinG: macros.p ?? null,
  carbsG: macros.c ?? null,
  fatG: macros.f ?? null,
});

/** A week: eggs and cheese bring most of the fat, chicken the cleanest protein, rice the most calories. */
const week: ParetoFood[] = [
  ...['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18'].flatMap((d) => [
    food(d, 'Eggs, Whole', 300, { p: 25, c: 2, f: 20 }),
    food(d, 'Basmati Rice, Cooked', 600, { p: 12, c: 130, f: 1 }),
    food(d, 'Chicken Breast', 330, { p: 62, c: 0, f: 7 }),
  ]),
  food('2026-11-19', 'eggs,  whole', 150, { p: 12.5, c: 1, f: 10 }),
  food('2026-11-19', 'Emmental Cheese', 380, { p: 28, c: 1, f: 30 }),
  food('2026-11-20', 'Emmental Cheese', 380, { p: 28, c: 1, f: 30 }),
  food('2026-11-20', 'Olive Oil', 120, { f: 14 }),
  food('2026-11-21', null, 200, { p: 5, c: 20, f: 10 }),
];

describe('foods over the period', () => {
  test('the same food however it was typed', () => {
    expect(foodKey('  Eggs,  WHOLE ')).toBe(foodKey('eggs, whole'));
    expect(foodKey('شُوفان مع حليب')).toBe(foodKey('شوفان مع حليب'));
    expect(foodKey('لبنـــة')).toBe(foodKey('لبنة'));
  });

  test('each food adds up its entries under its usual spelling; unnamed food counts only in the totals', () => {
    const { foods, period } = foodTotals(week);
    const eggs = foods.find((f) => f.name === 'Eggs, Whole');
    expect(eggs).toEqual({ name: 'Eggs, Whole', count: 5, kcal: 1350, proteinG: 112.5, carbsG: 9, fatG: 90 });
    expect(foods).toHaveLength(5);
    expect(period).toEqual({ kcal: 1230 * 4 + 150 + 760 + 120 + 200, proteinG: 99 * 4 + 12.5 + 56 + 5, fatG: 28 * 4 + 10 + 60 + 14 + 10, days: 7 });
  });
});

describe('the three views', () => {
  const { foods, period } = foodTotals(week);

  test('fat leak: most fat first, with its share of the period and how often', () => {
    const rows = paretoRanking(foods, period, 'fat');
    expect(rows.map((r) => r.name)).toEqual(['Eggs, Whole', 'Emmental Cheese', 'Chicken Breast', 'Olive Oil', 'Basmati Rice, Cooked']);
    expect(rows[0]).toMatchObject({ amount: 90, count: 5, share: 90 / 206 });
    expect(topThreeShare(rows)).toBeCloseTo((90 + 60 + 28) / 206);
  });

  test('cleanest protein: per 100 kcal, among foods that brought at least 15 g', () => {
    const rows = paretoRanking(foods, period, 'protein');
    expect(rows.map((r) => r.name)).toEqual(['Chicken Breast', 'Eggs, Whole', 'Emmental Cheese', 'Basmati Rice, Cooked']);
    expect(rows[0]?.proteinPer100Kcal).toBeCloseTo(18.8, 1);
    // Olive oil has no protein, and a food under 15 g in all would not make the list.
    expect(paretoRanking(foodTotals([food('2026-11-21', 'Whey bite', 40, { p: 9 })]).foods, period, 'protein')).toEqual([]);
  });

  test('biggest calories, at most five', () => {
    const rows = paretoRanking(foods, period, 'kcal');
    expect(rows[0]).toMatchObject({ name: 'Basmati Rice, Cooked', amount: 2400 });
    expect(rows).toHaveLength(5);
  });

  test('cutting the top fat source by 30%: the fat saved a week, and the same calories as carbs', () => {
    const top = paretoRanking(foods, period, 'fat')[0];
    // 90 g over 7 days: 27 g less a week, worth 60.75 g of carbs.
    expect(fatCut(top, 7)).toEqual({ name: 'Eggs, Whole', fatGPerWeek: 27, carbsGPerWeek: 60.75 });
    expect(fatCut(top, 14)?.fatGPerWeek).toBeCloseTo(13.5);
    expect(fatCut(undefined, 7)).toBeNull();
  });
});
