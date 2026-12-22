import { addDays, type IsoDate, toIsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { dayTotals, type MealValues, usualFoods } from '../logic/meals';
import { DAILY_LOG, FOOD_ENTRIES } from '../tables';

import { MANUAL_ORIGIN } from './food-entries-repo';
import { emptyManualDay, getDayNutrition, isValidKcal, writeManualDay } from './nutrition-repo';

/** One meal logged by hand. The one without a name can be a total typed before the first meal. */
export interface Meal extends MealValues {
  id: number;
}

export type NamedFood = MealValues & { name: string };

interface MealRow {
  id: number;
  name: string | null;
  kcal: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

const COLUMNS = 'id, name, kcal, protein_g, carbs_g, fat_g';
/** Meal types are Health Connect's; here it's never asked. */
const MEAL_TYPE_UNKNOWN = 0;
/** How far back "eaten lately" goes. */
const RECENT_DAYS = 60;

const toMeal = (r: MealRow): Meal => ({ id: r.id, name: r.name, kcal: r.kcal, proteinG: r.protein_g, carbsG: r.carbs_g, fatG: r.fat_g });

/** The day's meals logged by hand, in the order they were eaten. */
export async function listMeals(db: Db, date: IsoDate): Promise<Meal[]> {
  const rows = await db.all<MealRow>(`SELECT ${COLUMNS} FROM ${FOOD_ENTRIES} WHERE date = ? AND origin = ? ORDER BY start_time, id`, [
    date,
    MANUAL_ORIGIN,
  ]);
  return rows.map(toMeal);
}

/** The day's numbers follow its meals. */
async function recount(tx: Db, date: IsoDate, now: Date): Promise<void> {
  const meals = await listMeals(tx, date);
  if (meals.length === 0) await emptyManualDay(tx, date, now);
  else await writeManualDay(tx, date, dayTotals(meals), now);
}

async function insert(tx: Db, date: IsoDate, meal: MealValues, startTime: string, now: Date): Promise<void> {
  await tx.run(
    `INSERT INTO ${FOOD_ENTRIES} (date, start_time, name, meal_type, origin, kcal, protein_g, carbs_g, fat_g, synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [date, startTime, meal.name, MEAL_TYPE_UNKNOWN, MANUAL_ORIGIN, meal.kcal, meal.proteinG, meal.carbsG, meal.fatG, now.toISOString()],
  );
}

/** A meal more on the day, or with `id` that one changed. A total already there stays, as the day's first entry. */
export async function saveMeal(db: Db, date: IsoDate, meal: MealValues, id: number | null = null, now: Date = new Date()): Promise<void> {
  if (!isValidKcal(meal.kcal)) throw new Error(`Calories ${meal.kcal} out of range`);
  await db.transaction(async (tx) => {
    if (id !== null) {
      await tx.run(`UPDATE ${FOOD_ENTRIES} SET name = ?, kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ? WHERE id = ? AND origin = ?`, [
        meal.name,
        meal.kcal,
        meal.proteinG,
        meal.carbsG,
        meal.fatG,
        id,
        MANUAL_ORIGIN,
      ]);
    } else {
      const before = (await listMeals(tx, date)).length === 0 ? await getDayNutrition(tx, date) : null;
      if (before) await insert(tx, date, { ...before, name: null }, new Date(`${date}T00:00:00`).toISOString(), now);
      const eatenAt = date === toIsoDate(now) ? now : new Date(`${date}T12:00:00`);
      await insert(tx, date, meal, eatenAt.toISOString(), now);
    }
    await recount(tx, date, now);
  });
  notifyTablesChanged(FOOD_ENTRIES, DAILY_LOG);
}

export async function deleteMeal(db: Db, date: IsoDate, id: number, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.run(`DELETE FROM ${FOOD_ENTRIES} WHERE id = ? AND origin = ?`, [id, MANUAL_ORIGIN]);
    await recount(tx, date, now);
  });
  notifyTablesChanged(FOOD_ENTRIES, DAILY_LOG);
}

/** Named foods of the last two months, from here or from a food app: once each, the usual ones first. */
export async function listUsualFoods(db: Db, date: IsoDate): Promise<NamedFood[]> {
  const rows = await db.all<MealRow & { name: string }>(
    `SELECT ${COLUMNS} FROM ${FOOD_ENTRIES} WHERE name IS NOT NULL AND TRIM(name) != '' AND date > ? ORDER BY start_time DESC, id DESC`,
    [addDays(date, -RECENT_DAYS)],
  );
  return usualFoods(rows.map((r) => ({ name: r.name.trim(), kcal: r.kcal, proteinG: r.protein_g, carbsG: r.carbs_g, fatG: r.fat_g })));
}
