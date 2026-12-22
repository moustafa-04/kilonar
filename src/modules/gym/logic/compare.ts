import { addDays, type IsoDate } from '@/core/dates';

import { bodyWeightOn } from './standards';
import { groupSeries, type Session, type SetRow } from './strength';

export type ComparePeriod = 'week' | 'month' | 'quarter' | 'year';

export const PERIOD_DAYS: Record<ComparePeriod, number> = { week: 7, month: 30, quarter: 91, year: 365 };

export interface PeriodTotals {
  trainingDays: number;
  sets: number;
  tonnageKg: number;
}

export interface SeriesChange {
  exercise: string;
  variant: string;
  /** Best e1RM in each window. */
  current: number;
  previous: number;
  /** current / previous − 1. */
  change: number;
}

export interface PeriodComparison {
  period: ComparePeriod;
  /** The last N days through `date`, and the N days before them. */
  from: IsoDate;
  to: IsoDate;
  previousFrom: IsoDate;
  previousTo: IsoDate;
  current: PeriodTotals;
  previous: PeriodTotals;
  /**
   * Median change of the best e1RM across series trained in both windows.
   * The median keeps one odd day from moving the whole number.
   */
  strengthChange: number | null;
  /** The same per kg of body weight: stronger for the size? */
  relativeChange: number | null;
  bodyWeight: { current: number; previous: number } | null;
  /** Series trained in both windows, biggest gain first. */
  series: SeriesChange[];
  /** The log starts after the previous window began, so its totals are incomplete. */
  previousPartial: boolean;
  firstDate: IsoDate | null;
}

const isWorkingSet = (s: SetRow) => s.setType !== 'warmup';

function totals(rows: readonly SetRow[], from: IsoDate, to: IsoDate): PeriodTotals {
  const days = new Set<IsoDate>();
  let sets = 0;
  let tonnageKg = 0;
  for (const row of rows) {
    if (row.date < from || row.date > to || !isWorkingSet(row)) continue;
    days.add(row.date);
    sets++;
    if (row.weightKg !== null && row.reps !== null) tonnageKg += row.weightKg * row.reps;
  }
  return { trainingDays: days.size, sets, tonnageKg };
}

function bestIn(sessions: readonly Session[], from: IsoDate, to: IsoDate): number | null {
  let best: number | null = null;
  for (const s of sessions) {
    if (s.date >= from && s.date <= to && s.bestE1rm !== null && (best === null || s.bestE1rm > best)) best = s.bestE1rm;
  }
  return best;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? null) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** This period (the last N days through `date`) against the N days before it. */
export function comparePeriods(
  rows: readonly SetRow[],
  sessions: readonly Session[],
  period: ComparePeriod,
  date: IsoDate,
  weights: readonly { date: IsoDate; kg: number }[] = [],
): PeriodComparison {
  const days = PERIOD_DAYS[period];
  const from = addDays(date, -(days - 1));
  const previousTo = addDays(from, -1);
  const previousFrom = addDays(previousTo, -(days - 1));

  const series: SeriesChange[] = [];
  for (const list of groupSeries(sessions).values()) {
    const first = list[0];
    const current = bestIn(list, from, date);
    const previous = bestIn(list, previousFrom, previousTo);
    if (!first || current === null || previous === null) continue;
    series.push({ exercise: first.exercise, variant: first.variant, current, previous, change: current / previous - 1 });
  }
  series.sort((a, b) => b.change - a.change);

  const bwCurrent = bodyWeightOn(weights, date);
  const bwPrevious = bodyWeightOn(weights, previousTo);
  const bodyWeight = bwCurrent !== null && bwPrevious !== null ? { current: bwCurrent, previous: bwPrevious } : null;
  const strengthChange = median(series.map((s) => s.change));
  let firstDate: IsoDate | null = null;
  for (const row of rows) if (firstDate === null || row.date < firstDate) firstDate = row.date;

  return {
    period,
    from,
    to: date,
    previousFrom,
    previousTo,
    current: totals(rows, from, date),
    previous: totals(rows, previousFrom, previousTo),
    strengthChange,
    relativeChange:
      strengthChange !== null && bodyWeight
        ? median(series.map((s) => ((1 + s.change) * bodyWeight.previous) / bodyWeight.current - 1))
        : null,
    bodyWeight,
    series,
    previousPartial: firstDate !== null && firstDate > previousFrom,
    firstDate,
  };
}
