import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { getCurrentTarget } from './checkin';
import { macroTargets, type Range } from './logic/macros';
import { loadMacroBody } from './macro-body';
import { latestWeightOnOrBefore } from './repo/daily-log-repo';
import { type DayNutritionEntry, getDayNutrition } from './repo/nutrition-repo';

export interface NutritionView {
  entry: DayNutritionEntry | null;
  targetKcal: number | null;
  /** Macro ranges for today's body weight and calorie target; null before any weigh-in. */
  ranges: { proteinG: Range; fatG: Range; carbsG: Range } | null;
}

export async function loadNutritionView(db: Db, date: IsoDate): Promise<NutritionView> {
  const [entry, targetKcal, weightKg, body] = await Promise.all([
    getDayNutrition(db, date),
    getCurrentTarget(db, date),
    latestWeightOnOrBefore(db, date),
    loadMacroBody(db),
  ]);
  // Fat is a % of calories: of the target when there is one, otherwise of what was eaten.
  const kcal = targetKcal ?? entry?.kcal ?? null;
  return {
    entry,
    targetKcal,
    ranges: weightKg !== null && kcal !== null ? macroTargets({ ...body, weightKg }, kcal) : null,
  };
}
