import { daysBetween, type IsoDate, startOfWeek, type Weekday } from '@/core/dates';

import type { Program, WeighIn } from '../types';
import { judgedFrom, type Verdict, verdictFor } from './verdict';

export interface WeekAverage {
  weekStart: IsoDate;
  averageKg: number;
  /** Days with a weigh-in that week; missing days are skipped, not counted as 0. */
  days: number;
}

export interface WeekChange extends WeekAverage {
  /** Change from the previous week's average; null for the first week or after a gap. */
  deltaKg: number | null;
  /** The same change as % of the previous week's average. */
  deltaPct: number | null;
  /** Days weighed the week before; 0 without one. */
  daysBefore: number;
}

/** An average of fewer mornings than this moves too much with water to judge a week by. */
const MIN_JUDGED_DAYS = 3;
/** Water alone moves a week's average this much, in % of the weight; the target band is narrower than that. */
const WEEK_NOISE_PCT = 0.3;

/** Average weight per calendar week, oldest week first. */
export function weeklyAverages(weighIns: readonly WeighIn[], weekStartDay: Weekday): WeekAverage[] {
  const weeks = new Map<IsoDate, { sum: number; days: number }>();
  for (const { date, weightKg } of weighIns) {
    const weekStart = startOfWeek(date, weekStartDay);
    const week = weeks.get(weekStart) ?? { sum: 0, days: 0 };
    week.sum += weightKg;
    week.days += 1;
    weeks.set(weekStart, week);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([weekStart, { sum, days }]) => ({ weekStart, averageKg: sum / days, days }));
}

/** Adds the change from the week before. Weeks without weigh-ins break the chain. */
export function withWeeklyChange(weeks: readonly WeekAverage[]): WeekChange[] {
  return weeks.map((week, i) => {
    const prev = weeks[i - 1];
    if (!prev || daysBetween(prev.weekStart, week.weekStart) !== 7) return { ...week, deltaKg: null, deltaPct: null, daysBefore: 0 };
    const deltaKg = week.averageKg - prev.averageKg;
    return { ...week, deltaKg, deltaPct: (deltaKg / prev.averageKg) * 100, daysBefore: prev.days };
  });
}

/** Whether a week's change was on target, give or take the water; null in the program's first weeks, or with too few mornings on either side. */
export function weekVerdict(week: WeekChange, program: Pick<Program, 'type' | 'startDate' | 'rateMinPct' | 'rateMaxPct'> | null): Verdict | null {
  if (!program || week.deltaPct === null || week.weekStart < judgedFrom(program)) return null;
  if (Math.min(week.days, week.daysBefore) < MIN_JUDGED_DAYS) return null;
  return verdictFor({ ...program, rateMinPct: program.rateMinPct - WEEK_NOISE_PCT, rateMaxPct: program.rateMaxPct + WEEK_NOISE_PCT }, week.deltaPct);
}
