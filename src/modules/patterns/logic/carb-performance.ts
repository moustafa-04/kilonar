import { addDays, type IsoDate } from '@/core/dates';
import type { LiftSession } from '@/core/modules/types';

import { mean, median, mulberry32, twoGroupPermutationP } from '../stats';

/** Training days needed (with carbs logged for the day that counts). */
export const MIN_CARB_SESSIONS = 12;
/** Each half of the split needs this many days. */
const MIN_GROUP = 5;
/** A day with less than this is a logging gap, not a low-carb day. */
const MIN_LOGGED_CARBS_G = 20;
/** Below this, "no clear difference". */
export const MIN_CARB_DIFF_PCT = 0.5;
const PERMUTATIONS = 2000;

export interface TrainingDay {
  date: IsoDate;
  /** Main-lift e1RM vs the 4 weeks before (1.0 = at recent best); null when not measurable. */
  perf: number | null;
  /** The day's volume vs the usual volume of the same exercises (1.0 = usual); null without sets. */
  volume: number | null;
}

export type CarbLag = 0 | 1;

export interface CarbSignal {
  /** 1: carbs the day before; 0: the same day. */
  lag: CarbLag;
  /** The split: more than this many grams is "high". */
  medianCarbsG: number;
  sessions: number;
  /** Mean performance on high-carb days vs low-carb days, %. */
  perfDiffPct: number;
  /** The same for volume; null when volume couldn't be compared. */
  volumeDiffPct: number | null;
  /** Chance that a split this uneven appears from shuffled days. */
  p: number;
}

export type CarbResult = { ok: true; signal: CarbSignal } | { ok: false; sessions: number };

/**
 * Each day's volume relative to the usual: Σ volume ÷ Σ each exercise's
 * median session volume. Comparing raw volume would mostly compare leg
 * days with arm days.
 */
export function relativeVolumeByDay(sessions: readonly LiftSession[]): Map<IsoDate, number> {
  const bySeries = new Map<string, number[]>();
  for (const s of sessions) {
    if (s.volumeKg <= 0) continue;
    bySeries.set(s.series, [...(bySeries.get(s.series) ?? []), s.volumeKg]);
  }
  const usual = new Map([...bySeries].map(([series, list]) => [series, median(list)]));
  const totals = new Map<IsoDate, { volume: number; usual: number }>();
  for (const s of sessions) {
    const u = usual.get(s.series);
    if (s.volumeKg <= 0 || !u) continue;
    const t = totals.get(s.date) ?? { volume: 0, usual: 0 };
    t.volume += s.volumeKg;
    t.usual += u;
    totals.set(s.date, t);
  }
  return new Map([...totals].map(([date, t]) => [date, t.volume / t.usual]));
}

const pctDiff = (high: readonly number[], low: readonly number[]) => (mean(high) / mean(low) - 1) * 100;

function signalForLag(carbs: ReadonlyMap<IsoDate, number>, days: readonly TrainingDay[], lag: CarbLag): CarbSignal | null {
  const paired = days.flatMap((d) => {
    const c = carbs.get(addDays(d.date, -lag));
    return c !== undefined && c >= MIN_LOGGED_CARBS_G && d.perf !== null ? [{ ...d, perf: d.perf, carbs: c }] : [];
  });
  if (paired.length < MIN_CARB_SESSIONS) return null;
  const cut = median(paired.map((d) => d.carbs));
  const high = paired.filter((d) => d.carbs > cut);
  const low = paired.filter((d) => d.carbs <= cut);
  if (high.length < MIN_GROUP || low.length < MIN_GROUP) return null;

  const highPerf = high.map((d) => d.perf);
  const lowPerf = low.map((d) => d.perf);
  const { p } = twoGroupPermutationP(highPerf, lowPerf, { random: mulberry32(7 + lag), maxPermutations: PERMUTATIONS });
  const highVol = high.flatMap((d) => (d.volume === null ? [] : [d.volume]));
  const lowVol = low.flatMap((d) => (d.volume === null ? [] : [d.volume]));
  return {
    lag,
    medianCarbsG: cut,
    sessions: paired.length,
    perfDiffPct: pctDiff(highPerf, lowPerf),
    volumeDiffPct: highVol.length >= MIN_GROUP && lowVol.length >= MIN_GROUP ? pctDiff(highVol, lowVol) : null,
    p,
  };
}

/**
 * Splits training days at the median carbs of the day before (or the same
 * day) and compares performance between the halves. Tries both days and
 * keeps the clearer one (smaller p; the day before on a tie). Days without
 * logged carbs or without a measurable session are left out.
 */
export function carbPerformance(carbs: ReadonlyMap<IsoDate, number>, days: readonly TrainingDay[]): CarbResult {
  const candidates = ([1, 0] as const).flatMap((lag) => signalForLag(carbs, days, lag) ?? []);
  const best = candidates.reduce<CarbSignal | null>((b, c) => (b === null || c.p < b.p ? c : b), null);
  if (best) return { ok: true, signal: best };
  const usable = days.filter(
    (d) => d.perf !== null && [0, 1].some((lag) => (carbs.get(addDays(d.date, -lag)) ?? 0) >= MIN_LOGGED_CARBS_G),
  ).length;
  return { ok: false, sessions: usable };
}

export type CarbConfidence = 'clear' | 'possible' | 'chance';

export const carbConfidence = (p: number): CarbConfidence => (p < 0.05 ? 'clear' : p < 0.2 ? 'possible' : 'chance');
