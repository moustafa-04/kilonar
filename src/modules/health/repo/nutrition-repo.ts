import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import type { DayTotals } from '../logic/meals';
import { DAILY_LOG, FOOD_ENTRIES } from '../tables';

import { MANUAL_ORIGIN } from './food-entries-repo';

export type NutritionSource = 'manual' | 'health_connect';

export interface DayNutritionEntry extends DayTotals {
  source: NutritionSource | null;
  /** False when something was eaten that isn't in it: the calculations leave the day's food out then. */
  complete: boolean;
}

/** The day's calories and macros, or null when no calories are logged. */
export async function getDayNutrition(db: Db, date: IsoDate): Promise<DayNutritionEntry | null> {
  const row = await db.first<{
    kcal: number | null;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
    nutrition_source: NutritionSource | null;
    food_incomplete: 0 | 1;
  }>(`SELECT kcal, protein_g, carbs_g, fat_g, nutrition_source, food_incomplete FROM ${DAILY_LOG} WHERE date = ?`, [date]);
  if (!row || row.kcal === null) return null;
  return {
    kcal: row.kcal,
    proteinG: row.protein_g,
    carbsG: row.carbs_g,
    fatG: row.fat_g,
    source: row.nutrition_source,
    complete: row.food_incomplete === 0,
  };
}

export function isValidKcal(kcal: number): boolean {
  return Number.isFinite(kcal) && kcal >= 0 && kcal <= 10_000;
}

/** The day's numbers as entered by hand; Health Connect sync won't overwrite them. */
export async function writeManualDay(db: Db, date: IsoDate, values: DayTotals, now: Date): Promise<void> {
  await db.run(
    `INSERT INTO ${DAILY_LOG} (date, kcal, protein_g, carbs_g, fat_g, nutrition_source, updated_at)
     VALUES (?, ?, ?, ?, ?, 'manual', ?)
     ON CONFLICT(date) DO UPDATE SET
       kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
       fat_g = excluded.fat_g, nutrition_source = 'manual', updated_at = excluded.updated_at`,
    [date, values.kcal, values.proteinG, values.carbsG, values.fatG, now.toISOString()],
  );
}

/** Takes the numbers entered by hand off the day. */
export async function emptyManualDay(db: Db, date: IsoDate, now: Date): Promise<void> {
  await db.run(
    `UPDATE ${DAILY_LOG}
     SET kcal = NULL, protein_g = NULL, carbs_g = NULL, fat_g = NULL, sodium_mg = NULL, nutrition_source = NULL,
         food_incomplete = 0, updated_at = ?
     WHERE date = ? AND nutrition_source = 'manual'`,
    [now.toISOString(), date],
  );
}

const deleteMeals = (db: Db, date: IsoDate) => db.run(`DELETE FROM ${FOOD_ENTRIES} WHERE date = ? AND origin = ?`, [date, MANUAL_ORIGIN]);

/** The whole day's food as one total, in place of any meals logged for it. */
export async function saveManualNutrition(db: Db, date: IsoDate, values: DayTotals, now: Date = new Date()): Promise<void> {
  if (!isValidKcal(values.kcal)) throw new Error(`Calories ${values.kcal} out of range`);
  await db.transaction(async (tx) => {
    await deleteMeals(tx, date);
    await writeManualDay(tx, date, values, now);
  });
  notifyTablesChanged(DAILY_LOG, FOOD_ENTRIES);
}

/** Drops what was entered by hand so the next Health Connect sync fills the day again. */
export async function clearManualNutrition(db: Db, date: IsoDate, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await deleteMeals(tx, date);
    await emptyManualDay(tx, date, now);
  });
  notifyTablesChanged(DAILY_LOG, FOOD_ENTRIES);
}

/** Marks a day on which more was eaten than was logged: its food stays out of the burn estimate and the averages. */
export async function setFoodIncomplete(db: Db, date: IsoDate, incomplete: boolean, now: Date = new Date()): Promise<void> {
  await db.run(
    `INSERT INTO ${DAILY_LOG} (date, food_incomplete, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET food_incomplete = excluded.food_incomplete, updated_at = excluded.updated_at`,
    [date, incomplete ? 1 : 0, now.toISOString()],
  );
  notifyTablesChanged(DAILY_LOG);
}
