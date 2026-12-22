import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { loadDailyTarget } from './daily-target-overview';
import { listMeals, listUsualFoods, type Meal, type NamedFood } from './repo/meals-repo';
import { type DayNutritionEntry, getDayNutrition } from './repo/nutrition-repo';

/** One day of food, as the logging sheet needs it. */
export interface FoodDay {
  date: IsoDate;
  entry: DayNutritionEntry | null;
  /** Logged by hand, one by one; none when the day is a single total or comes from a food app. */
  meals: Meal[];
  targetKcal: number | null;
  /** Eaten lately, to add again with a tap. */
  usual: NamedFood[];
}

export async function loadFoodDay(db: Db, date: IsoDate): Promise<FoodDay> {
  const [entry, meals, target, usual] = await Promise.all([
    getDayNutrition(db, date),
    listMeals(db, date),
    loadDailyTarget(db, date),
    listUsualFoods(db, date),
  ]);
  return { date, entry, meals, targetKcal: target.balance?.targetKcal ?? null, usual };
}
