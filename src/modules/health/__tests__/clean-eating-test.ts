import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { loadCleanEating } from '../clean-eating-overview';
import { loadFoodPareto } from '../food-pareto-overview';
import { runHealthSync, type HealthSource } from '../healthconnect/sync';
import type { RawNutritionRecord } from '../logic/nutrition-records';
import { healthMigrations } from '../migrations';
import { listFoodEntries, replaceFoodEntries } from '../repo/food-entries-repo';

const DATE = '2026-11-10';
const at = (date: string, hour: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, hour).toISOString();
};
const record = (date: string, name: string, amounts: Record<string, number>, origin = 'com.cronometer.android'): RawNutritionRecord => ({
  startTime: at(date, 12),
  name,
  mealType: 2,
  origin,
  amounts,
});

/** A clean day of whole food, as a food app writes it to Health Connect (grams; sodium in grams too). */
const cleanDay = (date: string) => [
  record(date, 'Chicken breast', { energy: 900, protein: 160, saturatedFat: 5, transFat: 0, sugar: 0, dietaryFiber: 0, sodium: 0.5 }),
  record(date, 'Rice', { energy: 800, protein: 15, saturatedFat: 1, transFat: 0, sugar: 1, dietaryFiber: 3, sodium: 0.01 }),
  record(date, 'Lentils', { energy: 500, protein: 35, saturatedFat: 0.5, transFat: 0, sugar: 6, dietaryFiber: 30, sodium: 0.4 }),
];

describe('clean eating, food by food', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  });
  afterEach(() => db.close());

  test('stores each food with its nutrients; sodium in mg; a missing nutrient stays empty', async () => {
    await replaceFoodEntries(db, DATE, DATE, [record(DATE, 'Labneh', { energy: 160, protein: 9, sodium: 0.4 })], 'x');
    expect(await listFoodEntries(db, DATE, DATE)).toEqual([
      expect.objectContaining({ date: DATE, name: 'Labneh', kcal: 160, proteinG: 9, sodiumMg: 400, sugarG: null, transFatG: null }),
    ]);
  });

  test('a new sync replaces the days it covers, so a food deleted in the food app goes too', async () => {
    await replaceFoodEntries(db, DATE, DATE, cleanDay(DATE), 'x');
    await replaceFoodEntries(db, DATE, DATE, cleanDay(DATE).slice(0, 1), 'y');
    expect(await listFoodEntries(db, DATE, DATE)).toHaveLength(1);
  });

  test('two apps writing food: each day keeps the one that wrote most, so nothing counts twice', async () => {
    await replaceFoodEntries(
      db,
      DATE,
      DATE,
      [...cleanDay(DATE), record(DATE, 'Day total', { energy: 2200 }, 'com.other.app')],
      'x',
    );
    const entries = await listFoodEntries(db, DATE, DATE);
    expect(entries.map((e) => e.origin)).toEqual(['com.cronometer.android', 'com.cronometer.android', 'com.cronometer.android']);
  });

  test('the score of today so far, its clean calories, the foods that pulled it down, and the week', async () => {
    for (let i = 1; i <= 7; i++) await replaceFoodEntries(db, addDays(DATE, -i), addDays(DATE, -i), cleanDay(addDays(DATE, -i)), 'x');
    await replaceFoodEntries(
      db,
      DATE,
      DATE,
      [
        ...cleanDay(DATE),
        record(DATE, 'Croissant', { energy: 460, protein: 9, saturatedFat: 13, transFat: 0.3, sugar: 12, dietaryFiber: 2, sodium: 0.5 }),
        record(DATE, 'Cola', { energy: 280, sugar: 78, dietaryFiber: 0, sodium: 0.05 }),
      ],
      'x',
    );

    const o = await loadCleanEating(db, DATE);
    expect(o.totalKcal).toBe(2940);
    expect(o.cleanKcal).toBe(2200);
    expect(o.flagged.map((f) => f.name)).toEqual(['Croissant', 'Cola']);
    expect(o.flagged.map((f) => f.flags)).toEqual([['processed'], ['processed', 'sugar']]);
    // The croissant's 0.3 g of trans fat is the industrial kind: −10. The sugar of the
    // croissant and the cola, 90 g, is all from processed food: −15. Fibre 35 g: +5.
    expect(o.today?.fats.points).toBe(-10);
    expect(o.today?.sugar).toMatchObject({ points: -15, processedG: 90 });
    expect(o.today?.fiber.points).toBe(5);
    expect(o.today?.score).toBe(80);
    expect(o).toMatchObject({ yesterday: 100, days: 7, cleanDays: 7 });
  });

  test('the 80/20 view reads each food with its fat and carbs, today included', async () => {
    await replaceFoodEntries(db, addDays(DATE, -7), DATE, [
      record(addDays(DATE, -7), 'Eggs', { energy: 150, protein: 12, totalCarbohydrate: 1, totalFat: 10 }),
      record(addDays(DATE, -1), 'Eggs', { energy: 150, protein: 12, totalCarbohydrate: 1, totalFat: 10 }),
      record(DATE, 'eggs', { energy: 150, protein: 12, totalCarbohydrate: 1, totalFat: 10 }),
    ], 'x');
    const week = await loadFoodPareto(db, DATE, 7);
    expect(week.foods).toEqual([{ name: 'Eggs', count: 2, kcal: 300, proteinG: 24, carbsG: 2, fatG: 20 }]);
    expect(week.period).toMatchObject({ fatG: 20, days: 2 });
    expect((await loadFoodPareto(db, DATE, 14)).foods[0]?.count).toBe(3);
  });

  test('no foods yet: nothing to score', async () => {
    expect((await loadCleanEating(db, DATE)).today).toBeNull();
  });

  test('the sync stores the foods: 60 days the first time, then the last few again', async () => {
    const reads: string[] = [];
    const source: HealthSource = {
      granted: new Set(['nutrition']),
      nutritionByDay: async () => [],
      foodRecords: async (from) => {
        reads.push(from);
        return cleanDay(DATE);
      },
      stepsByDay: async () => [],
      restingHrByDay: async () => [],
      sleepSessions: async () => [],
      heartRateBpms: async () => [],
    };
    await runHealthSync(db, source, DATE, new Date(`${DATE}T08:00:00`));
    await runHealthSync(db, source, DATE, new Date(`${DATE}T09:00:00`));
    expect(reads[0]).toBe(addDays(DATE, -59));
    expect(reads[1]).toBe(addDays(DATE, -3));
    expect(await listFoodEntries(db, DATE, DATE)).toHaveLength(3);
  });
});
