import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { type FoodTotal, foodTotals, type PeriodTotals } from './logic/food-pareto';
import { listFoodEntries } from './repo/food-entries-repo';

export type ParetoPeriod = 7 | 14;

export interface FoodParetoOverview {
  from: IsoDate;
  to: IsoDate;
  foods: FoodTotal[];
  period: PeriodTotals;
}

/** Each food of the last 7 or 14 days, today included, from what the food app wrote food by food. */
export async function loadFoodPareto(db: Db, date: IsoDate, days: ParetoPeriod): Promise<FoodParetoOverview> {
  const from = addDays(date, -(days - 1));
  const entries = await listFoodEntries(db, from, date);
  return { from, to: date, ...foodTotals(entries) };
}
