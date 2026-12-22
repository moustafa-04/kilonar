import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import { createTestDb } from '@/test-utils/node-db';

import { loadCleanEating } from '../clean-eating-overview';
import { loadFoodDay } from '../food-day';
import { syncHealthData } from '../healthconnect/sync';
import { dayTotals, kcalOfMacros, matchingFoods, usualFoods } from '../logic/meals';
import { healthMigrations } from '../migrations';
import { listDailyKcal } from '../repo/daily-log-repo';
import { listFoodEntries } from '../repo/food-entries-repo';
import { deleteMeal, listMeals, listUsualFoods, saveMeal } from '../repo/meals-repo';
import { clearManualNutrition, getDayNutrition, saveManualNutrition, setFoodIncomplete } from '../repo/nutrition-repo';

const DAY = '2027-01-06' as IsoDate;
const NOW = new Date(`${DAY}T13:00:00`);
const meal = (name: string | null, kcal: number, proteinG: number | null = null) => ({ name, kcal, proteinG, carbsG: null, fatG: null });

describe('the day out of its meals', () => {
  test('a macro known for most of the calories is summed; for only part of them it stays unknown', () => {
    expect(dayTotals([meal('a', 500, 40), meal('b', 600, 35), meal('coffee', 60)])).toEqual({ kcal: 1160, proteinG: 75, carbsG: null, fatG: null });
    expect(dayTotals([meal('a', 500, 40), meal('b', 600)]).proteinG).toBeNull();
    expect(dayTotals([])).toEqual({ kcal: 0, proteinG: null, carbsG: null, fatG: null });
  });

  test('calories out of the macros', () => {
    expect(kcalOfMacros({ proteinG: 30, carbsG: 50, fatG: 10 })).toBe(410);
    expect(kcalOfMacros({ proteinG: 30, carbsG: null, fatG: null })).toBe(120);
    expect(kcalOfMacros({ proteinG: null, carbsG: null, fatG: null })).toBeNull();
  });

  test('the usual foods: once each as they were last time, the frequent first', () => {
    const foods = [{ name: 'Rice', kcal: 300 }, { name: 'أرز بحليب', kcal: 250 }, { name: 'rice ', kcal: 200 }, { name: 'Eggs', kcal: 160 }];
    expect(usualFoods(foods)).toEqual([foods[0], foods[1], foods[3]]);
    expect(matchingFoods(foods, 'ارز')).toEqual([foods[1]]);
    expect(matchingFoods(foods, ' ')).toHaveLength(4);
  });
});

describe('meals logged by hand', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    setActiveModules([]);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test('the day follows them: added, changed, deleted', async () => {
    await saveMeal(db, DAY, meal('فول', 400, 20), null, NOW);
    await saveMeal(db, DAY, meal('دجاج ورز', 700, 50), null, NOW);
    expect(await getDayNutrition(db, DAY)).toEqual({ kcal: 1100, proteinG: 70, carbsG: null, fatG: null, source: 'manual', complete: true });

    const [first, second] = await listMeals(db, DAY);
    await saveMeal(db, DAY, meal('فول', 350, 18), first?.id, NOW);
    expect(await getDayNutrition(db, DAY)).toMatchObject({ kcal: 1050, proteinG: 68 });

    await deleteMeal(db, DAY, first?.id ?? 0, NOW);
    await deleteMeal(db, DAY, second?.id ?? 0, NOW);
    expect(await getDayNutrition(db, DAY)).toBeNull();
    // Nothing logged isn't a day of 0 calories.
    expect((await listDailyKcal(db)).has(DAY)).toBe(false);
  });

  test('a total typed first stays, with the meals on top of it; a total typed after replaces them', async () => {
    await saveManualNutrition(db, DAY, { kcal: 900, proteinG: 60, carbsG: 90, fatG: 30 }, NOW);
    await saveMeal(db, DAY, meal('تفاحة', 80), null, NOW);
    expect((await listMeals(db, DAY)).map((m) => [m.name, m.kcal])).toEqual([[null, 900], ['تفاحة', 80]]);
    expect(await getDayNutrition(db, DAY)).toMatchObject({ kcal: 980, proteinG: 60 });

    await saveManualNutrition(db, DAY, { kcal: 1500, proteinG: null, carbsG: null, fatG: null }, NOW);
    expect(await listMeals(db, DAY)).toEqual([]);
    expect(await getDayNutrition(db, DAY)).toMatchObject({ kcal: 1500, proteinG: null });
  });

  test('a sync leaves them alone, and back to the food app takes them off', async () => {
    const source = {
      granted: new Set(['nutrition'] as const),
      nutritionByDay: async () => [{ date: DAY, kcal: 2100, proteinG: 120, carbsG: 200, fatG: 70, sodiumMg: 2000 }],
      foodRecords: async () => [
        { startTime: `${DAY}T10:00:00`, endTime: `${DAY}T10:00:00`, name: 'Oats', mealType: 1, origin: 'app', amounts: { energy: 300, protein: 10 } },
        { startTime: `${DAY}T12:00:00`, endTime: `${DAY}T12:00:00`, name: 'Tuna', mealType: 2, origin: 'app', amounts: { energy: 200, protein: 40 } },
      ],
    } as unknown as Parameters<typeof syncHealthData>[1];
    await saveMeal(db, DAY, meal('عدس', 450, 25), null, NOW);
    await syncHealthData(db, source, DAY, DAY, NOW);
    expect(await getDayNutrition(db, DAY)).toMatchObject({ kcal: 450, source: 'manual' });
    // The day's list is what its total says, whatever the app wrote besides.
    expect((await listFoodEntries(db, DAY, DAY)).map((f) => f.name)).toEqual(['عدس']);

    await clearManualNutrition(db, DAY, NOW);
    await syncHealthData(db, source, DAY, DAY, NOW);
    expect(await getDayNutrition(db, DAY)).toMatchObject({ kcal: 2100, source: 'health_connect' });
    expect((await listFoodEntries(db, DAY, DAY)).map((f) => f.name)).toEqual(['Oats', 'Tuna']);
    // A meal on top of the app's day keeps its total too.
    await saveMeal(db, DAY, meal('تمر', 100), null, NOW);
    expect(await getDayNutrition(db, DAY)).toMatchObject({ kcal: 2200, source: 'manual' });
  });

  test('a day with food left out is no day for the calculations, but still shows what it has', async () => {
    await saveMeal(db, DAY, meal('منسف', 900), null, NOW);
    await setFoodIncomplete(db, DAY, true, NOW);
    expect((await listDailyKcal(db)).has(DAY)).toBe(false);
    expect((await loadFoodDay(db, DAY)).entry).toMatchObject({ kcal: 900, complete: false });
    await setFoodIncomplete(db, DAY, false, NOW);
    expect((await listDailyKcal(db)).get(DAY)).toBe(900);
  });

  test('yesterday’s forgotten dinner goes to yesterday, and comes back as a usual food', async () => {
    const yesterday = addDays(DAY, -1);
    await saveMeal(db, yesterday, meal('كبسة', 800, 45), null, NOW);
    await saveMeal(db, DAY, meal('قهوة', 60), null, NOW);
    await saveMeal(db, DAY, meal('كبسة', 750, 40), null, NOW);
    expect(await getDayNutrition(db, yesterday)).toMatchObject({ kcal: 800 });
    expect((await listUsualFoods(db, DAY)).map((f) => [f.name, f.kcal])).toEqual([['كبسة', 750], ['قهوة', 60]]);
  });

  test('the clean-eating score has nothing to say about food logged by hand', async () => {
    await saveMeal(db, DAY, meal('شوربة', 300, 10), null, NOW);
    expect(await loadCleanEating(db, DAY)).toMatchObject({ byHand: true, today: null });
  });
});
