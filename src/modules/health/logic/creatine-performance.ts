import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { LiftSet } from '@/core/modules/types';

/** Sets in this range show endurance at a load; heavier ones are strength, lighter ones are cardio. */
const MIN_REPS = 6;
const MAX_REPS = 12;
/** Fewer comparisons than this and one good day decides. */
const MIN_PAIRS = 3;
const MIN_SERIES = 3;

/**
 * What counts as more than the usual ups and downs. On the real training log,
 * with no trial running, 13% of 28-day windows still clear these (70 windows,
 * Dec 2025 to Sep 2026), so training alone never gives the strong verdict.
 */
export const REPS_CLEAR_GAIN = 0.75;
export const E1RM_CLEAR_PCT = 4;
export const VOLUME_CLEAR_PCT = 8;

export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}

export interface RepsChange {
  /** Average reps per set at the compared loads, before and after. */
  before: number;
  after: number;
  gain: number;
  /** How many exercise + load pairs were compared. */
  pairs: number;
}

export interface PctChange {
  pct: number;
  series: number;
}

const inRange = (date: IsoDate, r: DateRange) => date >= r.from && date <= r.to;
const mean = (values: readonly number[]) => values.reduce((s, v) => s + v, 0) / values.length;

/**
 * Reps at the very same load on the same machine. The load has to be in the
 * 6–12 range before; afterwards every set of it counts, because 13 reps at
 * that load is exactly the improvement being looked for.
 */
export function repsAtSameLoad(sets: readonly LiftSet[], before: DateRange, after: DateRange): RepsChange | null {
  const groups = new Map<string, { before: number[]; after: number[] }>();
  for (const s of sets) {
    const isBefore = inRange(s.date, before);
    if (!isBefore && !inRange(s.date, after)) continue;
    if (isBefore && (s.reps < MIN_REPS || s.reps > MAX_REPS)) continue;
    const key = `${s.series}|${s.weightKg}`;
    const group = groups.get(key) ?? { before: [], after: [] };
    (isBefore ? group.before : group.after).push(s.reps);
    groups.set(key, group);
  }
  const pairs = [...groups.values()].filter((g) => g.before.length > 0 && g.after.length > 0);
  if (pairs.length < MIN_PAIRS) return null;
  const beforeAvg = mean(pairs.map((p) => mean(p.before)));
  const afterAvg = mean(pairs.map((p) => mean(p.after)));
  return { before: beforeAvg, after: afterAvg, gain: afterAvg - beforeAvg, pairs: pairs.length };
}

/** Per series: the average of `perSession` over its sessions in the range. */
function seriesAverages(
  sets: readonly LiftSet[],
  range: DateRange,
  perSession: (sets: readonly LiftSet[]) => number | null,
): Map<string, number> {
  const sessions = new Map<string, Map<IsoDate, LiftSet[]>>();
  for (const s of sets) {
    if (!inRange(s.date, range)) continue;
    const series = sessions.get(s.series) ?? new Map<IsoDate, LiftSet[]>();
    const day = series.get(s.date) ?? [];
    day.push(s);
    series.set(s.date, day);
    sessions.set(s.series, series);
  }
  const out = new Map<string, number>();
  for (const [series, days] of sessions) {
    const values = [...days.values()].flatMap((day) => {
      const value = perSession(day);
      return value === null ? [] : [value];
    });
    if (values.length > 0) out.set(series, mean(values));
  }
  return out;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/**
 * The median % change over the series present in both ranges. The log has
 * equipment and unit jumps (12.5 → 63 kg): one of them moved a mean by 20%.
 */
function pctChange(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): PctChange | null {
  const changes = [...a].flatMap(([series, before]) => {
    const after = b.get(series);
    return after === undefined || before <= 0 ? [] : [(after / before - 1) * 100];
  });
  return changes.length < MIN_SERIES ? null : { pct: median(changes), series: changes.length };
}

const bestE1rm = (day: readonly LiftSet[]) => {
  const inBand = day.filter((s) => s.reps >= MIN_REPS && s.reps <= MAX_REPS);
  return inBand.length > 0 ? Math.max(...inBand.map((s) => s.e1rm)) : null;
};
const volume = (day: readonly LiftSet[]) => day.reduce((sum, s) => sum + s.weightKg * s.reps, 0);

export interface PerformanceComparison {
  /** The 14 days before the trial, and the days from 75% saturation on. */
  before: DateRange;
  after: DateRange;
  /** Equally long and equally far before the baseline: the natural progress to beat. */
  prior: DateRange;
  /** The last session seen after 75%: training after it hasn't been imported. */
  lastSession: IsoDate | null;
  reps: RepsChange | null;
  priorReps: RepsChange | null;
  e1rm: PctChange | null;
  priorE1rm: PctChange | null;
  volume: PctChange | null;
  priorVolume: PctChange | null;
  /** More than was already being gained: reps at the same loads, or both 1RM and volume. */
  improved: boolean;
  /** Enough sessions on both sides to say anything. */
  enough: boolean;
}

/** Natural progress is at least zero: a slump before the trial doesn't make a normal month look like a response. */
const beyond = (gain: number, prior: number | null | undefined) => gain - Math.max(0, prior ?? 0);

/**
 * Before vs after 75% saturation, against the progress made over the same
 * length of time before the trial, so a good bulk isn't credited to creatine.
 */
export function comparePerformance(
  sets: readonly LiftSet[],
  startDate: IsoDate,
  saturatedOn: IsoDate,
  lastDay: IsoDate,
): PerformanceComparison {
  const before: DateRange = { from: addDays(startDate, -14), to: addDays(startDate, -1) };
  const after: DateRange = { from: saturatedOn, to: lastDay };
  // Midpoint to midpoint, in whole days.
  const gap = Math.round(daysBetween(before.from, after.from) / 2 + daysBetween(before.to, after.to) / 2);
  const prior: DateRange = { from: addDays(before.from, -gap), to: addDays(before.to, -gap) };

  const reps = repsAtSameLoad(sets, before, after);
  const priorReps = repsAtSameLoad(sets, prior, before);
  const e1rmBefore = seriesAverages(sets, before, bestE1rm);
  const volumeBefore = seriesAverages(sets, before, volume);
  const e1rm = pctChange(e1rmBefore, seriesAverages(sets, after, bestE1rm));
  const priorE1rm = pctChange(seriesAverages(sets, prior, bestE1rm), e1rmBefore);
  const vol = pctChange(volumeBefore, seriesAverages(sets, after, volume));
  const priorVolume = pctChange(seriesAverages(sets, prior, volume), volumeBefore);

  const repsUp = reps !== null && beyond(reps.gain, priorReps?.gain) >= REPS_CLEAR_GAIN;
  const strengthUp =
    e1rm !== null &&
    vol !== null &&
    beyond(e1rm.pct, priorE1rm?.pct) >= E1RM_CLEAR_PCT &&
    beyond(vol.pct, priorVolume?.pct) >= VOLUME_CLEAR_PCT;

  const seen = sets.filter((s) => inRange(s.date, after)).map((s) => s.date);
  return {
    before,
    after,
    prior,
    lastSession: seen.reduce<IsoDate | null>((latest, d) => (latest === null || d > latest ? d : latest), null),
    reps,
    priorReps,
    e1rm,
    priorE1rm,
    volume: vol,
    priorVolume,
    improved: repsUp || strengthUp,
    enough: reps !== null || (e1rm !== null && vol !== null),
  };
}
