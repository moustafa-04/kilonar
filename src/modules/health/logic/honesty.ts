import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import { projectWeight } from './projection';
import { KCAL_PER_KG } from './tdee';
import { type TrendPoint, trendOn, trendRate } from './trend';

/** A week counts with this many days of food logged. */
const MIN_LOGGED_DAYS = 5;
/** The weeks the report looks back on. */
export const HONESTY_WEEKS = 4;
/** How far back the pace forecast is checked from. */
export const PACE_CHECK_DAYS = 28;

/** One check-in week: what its maintenance estimate predicted for the scale, and what the scale did. */
export interface WeekCheck {
  weekStart: IsoDate;
  /** The check-in's maintenance estimate. */
  tdee: number;
  eatenKcal: number;
  /** (eaten − maintenance) × 7 ÷ 7700. */
  predictedKg: number;
  /** The trend's change over the week, read the lag later. */
  actualKg: number;
  /** How far off the maintenance estimate was, kcal a day: positive = it was too high (you gained more than predicted). */
  errorKcal: number;
}

/**
 * Each check-in week that's far enough behind for the trend to show it:
 * eating against the maintenance estimate predicts the trend's change; the
 * trend lags the food by `lagDays`, so it's read that much later. Weeks
 * with under 5 days of food, or still settling into a new program, are left out.
 */
export function energyChecks(input: {
  checkIns: readonly { weekStart: IsoDate; tdee: number | null }[];
  kcalByDate: ReadonlyMap<IsoDate, number>;
  trend: readonly TrendPoint[];
  lagDays: number;
  date: IsoDate;
  /** The first day a week may start on, for the program running then. */
  settledFrom: (weekStart: IsoDate) => IsoDate | undefined;
}): WeekCheck[] {
  const checks: WeekCheck[] = [];
  for (const c of input.checkIns) {
    if (c.tdee === null) continue;
    const weekEnd = addDays(c.weekStart, 6);
    const readTo = addDays(weekEnd, input.lagDays);
    if (readTo > input.date) continue;
    const settled = input.settledFrom(c.weekStart);
    if (settled !== undefined && c.weekStart < settled) continue;

    const eaten: number[] = [];
    for (let d = c.weekStart; d <= weekEnd; d = addDays(d, 1)) {
      const kcal = input.kcalByDate.get(d);
      if (kcal !== undefined) eaten.push(kcal);
    }
    const before = trendOn(input.trend, addDays(c.weekStart, input.lagDays - 1));
    const after = trendOn(input.trend, readTo);
    if (eaten.length < MIN_LOGGED_DAYS || before === null || after === null) continue;

    const eatenKcal = eaten.reduce((s, k) => s + k, 0) / eaten.length;
    const predictedKg = ((eatenKcal - c.tdee) * 7) / KCAL_PER_KG;
    const actualKg = after - before;
    checks.push({ weekStart: c.weekStart, tdee: c.tdee, eatenKcal, predictedKg, actualKg, errorKcal: ((actualKg - predictedKg) * KCAL_PER_KG) / 7 });
  }
  return checks.sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1)).slice(-HONESTY_WEEKS);
}

export type Accuracy = 'accurate' | 'fair' | 'off';

/** Within 100 kcal a day of the scale is as good as a food log allows; past 200 something is off. */
export function accuracyOf(errorKcal: number): Accuracy {
  const size = Math.abs(errorKcal);
  return size < 100 ? 'accurate' : size < 200 ? 'fair' : 'off';
}

export interface PaceCheck {
  from: IsoDate;
  /** % a week at the time. */
  ratePct: number;
  predictedKg: number;
  actualKg: number;
}

/** Four weeks ago, at the pace of the two weeks before: where the trend would be today, and where it is. `judged`: that pace meant something. */
export function paceCheck(trend: readonly TrendPoint[], date: IsoDate, judged: (from: IsoDate) => boolean = () => true): PaceCheck | null {
  const from = addDays(date, -PACE_CHECK_DAYS);
  if (!judged(from)) return null;
  const then = trend.filter((p) => p.date <= from);
  const rate = trendRate(then);
  const fromKg = then.at(-1)?.trendKg;
  const actualKg = trendOn(trend, date);
  if (!rate || fromKg === undefined || actualKg === null || (trend.at(-1)?.date ?? from) < date) return null;
  return { from, ratePct: rate.pctPerWeek, predictedKg: projectWeight(fromKg, rate.pctPerWeek, daysBetween(from, date) / 7), actualKg };
}
