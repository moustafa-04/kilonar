import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import type { FuelCheck } from '@/core/modules/types';

import { sentinel, SENTINEL } from './logic/sentinel';
import { listWeighIns } from './repo/daily-log-repo';
import { ACTIVITY_DAY, DAILY_KNOWN, WEEKLY_CHECKINS } from './tables';

/** Calories this close to the target count as met. */
export const KCAL_MET = 0.9;
/** The protein floor for building muscle, g per kg. */
export const PROTEIN_MET_G_PER_KG = 1.6;

/**
 * How [from, to] was fed and recovered: calories against the week's target,
 * protein per kg, and the resting-HR and sleep sentinel day by day. A day
 * counts toward compliance only when all three can be judged.
 */
export async function loadFuelCheck(db: Db, from: IsoDate, to: IsoDate): Promise<FuelCheck | null> {
  const [food, targets, weighIns, activity] = await Promise.all([
    db.all<{ date: string; kcal: number | null; protein_g: number | null }>(
      `SELECT date, kcal, protein_g FROM ${DAILY_KNOWN} WHERE date >= ? AND date <= ?`,
      [from, to],
    ),
    db.all<{ week_start: string; kcal_target: number }>(
      `SELECT week_start, kcal_target FROM ${WEEKLY_CHECKINS} WHERE kcal_target IS NOT NULL AND week_start <= ? ORDER BY week_start`,
      [to],
    ),
    listWeighIns(db),
    db.all<{ date: string; resting_hr: number | null; sleep_min: number | null }>(
      `SELECT date, resting_hr, sleep_min FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`,
      [addDays(from, -(SENTINEL.baselineDays + 1)), to],
    ),
  ]);
  const nights = activity.map((a) => ({ date: a.date, restingHr: a.resting_hr, sleepMin: a.sleep_min }));
  const foodByDate = new Map(food.map((f) => [f.date, f]));
  const targetOn = (d: IsoDate) => targets.filter((t) => t.week_start <= d).at(-1)?.kcal_target ?? null;
  const weightOn = (d: IsoDate) => weighIns.filter((w) => w.date <= d).at(-1)?.weightKg ?? null;

  let days = 0;
  let loggedDays = 0;
  let strainedDays = 0;
  let judgedDays = 0;
  let metDays = 0;
  let fullyJudged = 0;
  const kcalRatios: number[] = [];
  const proteinPerKg: number[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    days++;
    const eaten = foodByDate.get(d);
    const target = targetOn(d);
    const weight = weightOn(d);
    const logged = eaten?.kcal != null;
    if (logged) loggedDays++;
    const ratio = logged && target !== null ? (eaten?.kcal ?? 0) / target : null;
    const perKg = eaten?.protein_g != null && weight !== null ? eaten.protein_g / weight : null;
    if (ratio !== null) kcalRatios.push(ratio);
    if (perKg !== null) proteinPerKg.push(perKg);

    const s = sentinel(nights, d);
    if (s.ok) {
      judgedDays++;
      if (s.level !== 'calm') strainedDays++;
    }
    if (ratio !== null && perKg !== null && s.ok) {
      fullyJudged++;
      if (ratio >= KCAL_MET && perKg >= PROTEIN_MET_G_PER_KG && s.level === 'calm') metDays++;
    }
  }
  if (loggedDays === 0 && judgedDays === 0) return null;

  const mean = (values: readonly number[]) => (values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null);
  return {
    days,
    loggedDays,
    kcalRatio: mean(kcalRatios),
    proteinGPerKg: mean(proteinPerKg),
    strainedDays,
    judgedDays,
    compliance: fullyJudged > 0 ? metDays / fullyJudged : null,
  };
}
