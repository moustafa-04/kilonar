import { addDays, daysBetween, type IsoDate, startOfWeek, type Weekday } from '@/core/dates';

import { MIN_CALIBRATION_DAYS } from './energy-model';
import { estimateTdee } from './tdee';
import type { TrendPoint } from './trend';

/** A stream silent this long isn't assumed to carry on. */
const STALE_DAYS = 7;
const USUAL_FOOD_DAYS = 14;
/** The window can reach past any gap in this many weeks. */
const HORIZON_WEEKS = 10;
const INCOMPLETE_FOOD_RATIO = 0.5;

export type CalibrationStream = 'food' | 'weight' | 'steps';

export type CalibrationCountdown =
  /** The weekly check-in the first calibration lands on, if everything keeps being logged. */
  | {
      kind: 'on';
      date: IsoDate;
      daysLeft: number;
      collected: number;
      /** In a program's first two weeks nothing collected counts yet: the day it starts to. */
      countsFrom: IsoDate | null;
    }
  /** It can't come while this has stopped arriving. */
  | { kind: 'stopped'; stream: CalibrationStream }
  | { kind: 'unknown' };

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export interface CountdownInput {
  date: IsoDate;
  kcalByDate: ReadonlyMap<IsoDate, number>;
  trend: readonly TrendPoint[];
  /** Days with step data, through yesterday. */
  stepDays: ReadonlySet<IsoDate>;
  /** The first day energy balance may use, for a check-in ending on a given day. */
  notBefore: (weekEnd: IsoDate) => IsoDate | undefined;
  alpha: number;
  weekStartDay: Weekday;
}

/**
 * When the first calibration comes. It runs the real checks on the coming weeks,
 * with today onward filled in as if everything gets logged, so it can't disagree
 * with the calibration itself; gaps already in the past count as they are.
 */
export function calibrationCountdown(input: CountdownInput): CalibrationCountdown {
  const { date, kcalByDate, trend, stepDays, notBefore, alpha, weekStartDay } = input;
  const yesterday = addDays(date, -1);
  const recentFrom = addDays(date, -STALE_DAYS);

  const food = [...kcalByDate].filter(([d]) => d < date);
  // Nothing has stopped for someone who hasn't started.
  if (food.length === 0) return { kind: 'unknown' };
  if (!food.some(([d]) => d >= recentFrom)) return { kind: 'stopped', stream: 'food' };
  if (!trend.some((p) => p.date >= recentFrom && p.weightKg !== null)) return { kind: 'stopped', stream: 'weight' };
  if (![...stepDays].some((d) => d >= recentFrom)) return { kind: 'stopped', stream: 'steps' };

  const usual = median(food.slice(-USUAL_FOOD_DAYS).map(([, kcal]) => kcal));
  const lastKg = trend.at(-1)?.trendKg ?? 0;
  const lastWeek = addDays(startOfWeek(date, weekStartDay), 7 * HORIZON_WEEKS);

  const projectedFood = new Map(food);
  const projectedTrend = trend.filter((p) => p.date < date);
  for (let d = date; d < lastWeek; d = addDays(d, 1)) {
    projectedFood.set(d, usual);
    projectedTrend.push({ date: d, weightKg: lastKg, trendKg: lastKg });
  }

  // Each week's calibration uses its own program's days, so count those collected so far the same way.
  const settled = notBefore(yesterday);
  let collected = 0;
  for (let d = addDays(date, -(28 + STALE_DAYS)); d <= yesterday; d = addDays(d, 1)) {
    const kcal = kcalByDate.get(d);
    if ((!settled || d >= settled) && kcal !== undefined && kcal >= usual * INCOMPLETE_FOOD_RATIO && stepDays.has(d)) collected++;
  }

  for (let week = addDays(startOfWeek(date, weekStartDay), 7); week <= lastWeek; week = addDays(week, 7)) {
    const weekEnd = addDays(week, -1);
    const estimate = estimateTdee(projectedFood, projectedTrend, weekEnd, { notBefore: notBefore(weekEnd), alpha });
    if (estimate?.tdee == null || estimate.marginKcal === null) continue;
    let measurable = 0;
    for (let d = estimate.startDate; d <= estimate.endDate; d = addDays(d, 1)) {
      if (d >= date || stepDays.has(d)) measurable++;
    }
    if (measurable >= MIN_CALIBRATION_DAYS) {
      return { kind: 'on', date: week, daysLeft: daysBetween(date, week), collected, countsFrom: settled && settled > yesterday ? settled : null };
    }
  }
  return { kind: 'unknown' };
}
