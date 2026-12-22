import type { Program } from '../types';

import { KCAL_PER_KG } from './tdee';

/** Daily surplus (positive) or deficit (negative) that produces `ratePctPerWeek` of body weight per week. */
export function dailyKcalForRate(ratePctPerWeek: number, bodyWeightKg: number): number {
  return ((ratePctPerWeek / 100) * bodyWeightKg * KCAL_PER_KG) / 7;
}

export interface CalorieTarget {
  targetKcal: number;
  /** What the formula asked for before the weekly cap. */
  rawKcal: number;
  capped: boolean;
  /** The formula moved so little that last week's target stands. */
  steady: boolean;
}

/**
 * target = TDEE + the surplus/deficit for the middle of the program's band,
 * moved at most `maxWeeklyChange` from last week's target (no whiplash),
 * rounded to 10 kcal. A move under `deadband` is noise, not news: the target
 * stays, so it never jitters by 20 kcal a week.
 */
export function calorieTarget(input: {
  tdee: number;
  program: Pick<Program, 'rateMinPct' | 'rateMaxPct'>;
  bodyWeightKg: number;
  previousTarget: number | null;
  maxWeeklyChange: number;
  /** Overrides the program's mid-band surplus (see smartSurplus). */
  surplusKcal?: number;
  deadband?: number;
}): CalorieTarget {
  const { tdee, program, bodyWeightKg, previousTarget, maxWeeklyChange, deadband = 0 } = input;
  const midRate = (program.rateMinPct + program.rateMaxPct) / 2;
  const rawKcal = tdee + (input.surplusKcal ?? dailyKcalForRate(midRate, bodyWeightKg));
  if (previousTarget !== null && Math.abs(rawKcal - previousTarget) < deadband) {
    return { targetKcal: previousTarget, rawKcal, capped: false, steady: true };
  }
  let target = rawKcal;
  if (previousTarget !== null) {
    target = Math.min(previousTarget + maxWeeklyChange, Math.max(previousTarget - maxWeeklyChange, rawKcal));
  }
  const targetKcal = Math.round(target / 10) * 10;
  return { targetKcal, rawKcal, capped: targetKcal !== Math.round(rawKcal / 10) * 10, steady: false };
}
