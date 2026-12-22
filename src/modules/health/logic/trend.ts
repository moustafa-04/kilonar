import { addDays, type IsoDate } from '@/core/dates';

import type { WeighIn } from '../types';

export interface TrendPoint {
  date: IsoDate;
  /** The day's weigh-in, or null if none. */
  weightKg: number | null;
  /** Exponentially smoothed weight: the main number, far less noisy than daily weigh-ins. */
  trendKg: number;
}

/**
 * EMA trend for every calendar day from the first weigh-in through `until`
 * (default: the last weigh-in). A day without a weigh-in keeps the previous
 * day's trend; it never counts as a weight of 0.
 */
export function computeTrend(weighIns: readonly WeighIn[], alpha: number, until?: IsoDate): TrendPoint[] {
  const sorted = [...weighIns].sort((a, b) => (a.date < b.date ? -1 : 1));
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return [];

  const byDate = new Map(sorted.map((w) => [w.date, w.weightKg]));
  const end = until && until > last.date ? until : last.date;
  const points: TrendPoint[] = [];
  let trend = first.weightKg;
  for (let date = first.date; date <= end; date = addDays(date, 1)) {
    const weightKg = byDate.get(date) ?? null;
    if (weightKg !== null) trend += alpha * (weightKg - trend);
    points.push({ date, weightKg, trendKg: trend });
  }
  return points;
}

/** The trend at the end of `date` (the last point on or before it), or null before the first weigh-in. */
export function trendOn(points: readonly TrendPoint[], date: IsoDate): number | null {
  let value: number | null = null;
  for (const point of points) {
    if (point.date > date) break;
    value = point.trendKg;
  }
  return value;
}

export interface TrendRate {
  kgPerWeek: number;
  /** % of current body weight per week. */
  pctPerWeek: number;
  /** How many days of trend the rate was measured over. */
  windowDays: number;
}

/**
 * Rate of change of the trend (not of raw days) over the last `maxWindowDays`,
 * or over whatever history exists when it's shorter. Null with less than
 * `minWindowDays` of history.
 */
export function trendRate(points: readonly TrendPoint[], maxWindowDays = 14, minWindowDays = 7): TrendRate | null {
  const windowDays = Math.min(maxWindowDays, points.length - 1);
  const end = points.at(-1);
  const start = points.at(-1 - windowDays);
  if (windowDays < minWindowDays || !end || !start) return null;

  const kgPerWeek = ((end.trendKg - start.trendKg) / windowDays) * 7;
  return { kgPerWeek, pctPerWeek: (kgPerWeek / end.trendKg) * 100, windowDays };
}
