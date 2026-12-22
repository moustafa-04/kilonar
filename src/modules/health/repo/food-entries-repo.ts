import { type IsoDate, toIsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import type { Nutrients } from '../logic/clean-score';
import type { RawNutritionRecord } from '../logic/nutrition-records';
import { FOOD_ENTRIES } from '../tables';

/** The origin of what's logged by hand; every other one is an app's package name. */
export const MANUAL_ORIGIN = 'manual';

export interface FoodEntry extends Nutrients {
  date: IsoDate;
  name: string | null;
  mealType: number;
  origin: string | null;
  carbsG: number | null;
  fatG: number | null;
}

interface FoodRow {
  date: string;
  name: string | null;
  meal_type: number;
  origin: string | null;
  kcal: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  sat_fat_g: number | null;
  trans_fat_g: number | null;
  sugar_g: number | null;
  fiber_g: number | null;
  sodium_mg: number | null;
}

/** Each food as the food app wrote it, for [from, to]; replaces what was stored for those days, except what was logged by hand. */
export async function replaceFoodEntries(
  db: Db,
  from: IsoDate,
  to: IsoDate,
  records: readonly RawNutritionRecord[],
  syncedAt: string,
): Promise<number> {
  await db.run(`DELETE FROM ${FOOD_ENTRIES} WHERE date >= ? AND date <= ? AND origin IS NOT ?`, [from, to, MANUAL_ORIGIN]);
  let stored = 0;
  for (const r of records) {
    const date = toIsoDate(new Date(r.startTime));
    const a = r.amounts;
    if (date < from || date > to || a.energy === undefined) continue;
    const grams = (key: string) => (a[key] === undefined ? null : Math.round((a[key] ?? 0) * 100) / 100);
    await db.run(
      `INSERT INTO ${FOOD_ENTRIES}
         (date, start_time, name, meal_type, origin, kcal, protein_g, carbs_g, fat_g, sat_fat_g, trans_fat_g, sugar_g, fiber_g, sodium_mg, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        date,
        r.startTime,
        r.name,
        r.mealType,
        r.origin,
        Math.round(a.energy * 10) / 10,
        grams('protein'),
        grams('totalCarbohydrate'),
        grams('totalFat'),
        grams('saturatedFat'),
        grams('transFat'),
        grams('sugar'),
        grams('dietaryFiber'),
        a.sodium === undefined ? null : Math.round(a.sodium * 1000),
        syncedAt,
      ],
    );
    stored++;
  }
  return stored;
}

/**
 * Stored foods for [from, to], oldest first. A day logged by hand is what was
 * logged by hand, as its totals are. When more than one app wrote food, each
 * day keeps only the app that wrote the most of it, as Health Connect's own
 * daily totals would, so nothing is counted twice.
 */
export async function listFoodEntries(db: Db, from: IsoDate, to: IsoDate): Promise<FoodEntry[]> {
  const rows = await db.all<FoodRow>(
    `SELECT date, name, meal_type, origin, kcal, protein_g, carbs_g, fat_g, sat_fat_g, trans_fat_g, sugar_g, fiber_g, sodium_mg
     FROM ${FOOD_ENTRIES} WHERE date >= ? AND date <= ? ORDER BY start_time, id`,
    [from, to],
  );
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(`${r.date}|${r.origin}`, r.origin === MANUAL_ORIGIN ? Infinity : (counts.get(`${r.date}|${r.origin}`) ?? 0) + 1);
  const main = new Map<string, string | null>();
  for (const r of rows) {
    const current = main.get(r.date);
    if (current === undefined || (counts.get(`${r.date}|${r.origin}`) ?? 0) > (counts.get(`${r.date}|${current}`) ?? 0)) {
      main.set(r.date, r.origin);
    }
  }
  return rows
    .filter((r) => main.get(r.date) === r.origin)
    .map((r) => ({
      date: r.date,
      name: r.name,
      mealType: r.meal_type,
      origin: r.origin,
      kcal: r.kcal,
      proteinG: r.protein_g,
      carbsG: r.carbs_g,
      fatG: r.fat_g,
      satFatG: r.sat_fat_g,
      transFatG: r.trans_fat_g,
      sugarG: r.sugar_g,
      fiberG: r.fiber_g,
      sodiumMg: r.sodium_mg,
    }));
}
