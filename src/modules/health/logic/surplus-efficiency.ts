import { addDays, type IsoDate } from '@/core/dates';
import type { LiftSession } from '@/core/modules/types';

import { type TrendPoint, trendOn } from './trend';

export const EFFICIENCY_WINDOW_DAYS = 14;
/** Weight gain (% over the window) that, without strength gains, deserves a warning. */
export const FAT_GAIN_WEIGHT_PCT = 0.5;
/** A lift's reference session may be at most this old at the start of the window. */
const MAX_BASELINE_AGE_DAYS = 28;
/** Fewer lifts than this and one bad day decides the verdict. */
const MIN_LIFTS = 3;
/** The latest weigh-in must be this recent, or the trend is stale. */
const MAX_WEIGH_IN_AGE_DAYS = 7;

export type EfficiencyVerdict =
  /** Weight and strength both up. */
  | 'leanGain'
  /** Weight clearly up (> 0.5%), strength flat or down. */
  | 'weightWithoutStrength'
  /** Weight up a little, strength flat or down: too early to call. */
  | 'watch'
  /** Weight flat or down: no surplus to judge. */
  | 'notGaining';

export interface SurplusEfficiency {
  from: IsoDate;
  to: IsoDate;
  /** Trend weight change over the window. */
  weightKg: number;
  weightPct: number;
  /** Mean of each main lift's e1RM change, %. */
  strengthPct: number;
  /** How many main lifts were compared. */
  lifts: number;
  verdict: EfficiencyVerdict;
}

export type EfficiencyMissing = 'weight' | 'strength';

export type EfficiencyResult = { ok: true; value: SurplusEfficiency } | { ok: false; missing: EfficiencyMissing };

/**
 * Each main lift's latest e1RM in (from, to] against its latest one on or
 * before `from` (the same idea as trend weight "at" a date), in %, averaged
 * over the lifts that have both. Null with fewer than 3 such lifts.
 */
export function strengthChange(
  sessions: readonly LiftSession[],
  from: IsoDate,
  to: IsoDate,
): { pct: number; lifts: number } | null {
  const oldest = addDays(from, -MAX_BASELINE_AGE_DAYS);
  const bySeries = new Map<string, { before: LiftSession | null; after: LiftSession | null }>();
  for (const s of sessions) {
    if (!s.main || s.e1rm <= 0 || s.date < oldest || s.date > to) continue;
    const entry = bySeries.get(s.series) ?? { before: null, after: null };
    if (s.date <= from) {
      if (!entry.before || s.date >= entry.before.date) entry.before = s;
    } else if (!entry.after || s.date >= entry.after.date) {
      entry.after = s;
    }
    bySeries.set(s.series, entry);
  }
  const changes = [...bySeries.values()].flatMap(({ before, after }) =>
    before && after ? [(after.e1rm / before.e1rm - 1) * 100] : [],
  );
  if (changes.length < MIN_LIFTS) return null;
  return { pct: changes.reduce((s, c) => s + c, 0) / changes.length, lifts: changes.length };
}

export function efficiencyVerdict(weightPct: number, strengthPct: number): EfficiencyVerdict {
  if (weightPct <= 0) return 'notGaining';
  if (strengthPct > 0) return 'leanGain';
  return weightPct > FAT_GAIN_WEIGHT_PCT ? 'weightWithoutStrength' : 'watch';
}

/**
 * Is the surplus building muscle? Over the last 14 days, compares the
 * change in trend weight with the change in main-lift strength (Epley
 * e1RM). Missing data never throws: it says which side is missing.
 */
export function surplusEfficiency(
  trend: readonly TrendPoint[],
  lastWeighIn: IsoDate | null,
  sessions: readonly LiftSession[],
  date: IsoDate,
): EfficiencyResult {
  const from = addDays(date, -EFFICIENCY_WINDOW_DAYS);
  const start = trendOn(trend, from);
  const end = trendOn(trend, date);
  const first = trend[0];
  if (
    start === null ||
    end === null ||
    start <= 0 ||
    !first ||
    first.date > from ||
    lastWeighIn === null ||
    lastWeighIn < addDays(date, -MAX_WEIGH_IN_AGE_DAYS)
  ) {
    return { ok: false, missing: 'weight' };
  }
  const strength = strengthChange(sessions, from, date);
  if (!strength) return { ok: false, missing: 'strength' };

  const weightPct = (end / start - 1) * 100;
  return {
    ok: true,
    value: {
      from,
      to: date,
      weightKg: end - start,
      weightPct,
      strengthPct: strength.pct,
      lifts: strength.lifts,
      verdict: efficiencyVerdict(weightPct, strength.pct),
    },
  };
}
