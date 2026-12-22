import { addDays, type IsoDate } from '@/core/dates';

/** One day's recovery signals; any may be missing. */
export interface RecoveryInput {
  date: IsoDate;
  sleepMin: number | null;
  restingHr: number | null;
  /** Training performance index (1.0 = at recent best), on training days only. */
  perf: number | null;
}

export interface Baseline {
  sleepMin: number | null;
  restingHr: number | null;
  perf: number | null;
  sleepSd: number;
  rhrSd: number;
  perfSd: number;
}

const MIN_BASELINE_DAYS = 7;
const MIN_BASELINE_PERF = 3;
// Floors so a very regular stretch doesn't turn tiny changes into huge scores.
const SLEEP_SD_FLOOR = 30;
const RHR_SD_FLOOR = 2;
const PERF_SD_FLOOR = 0.03;

function stats(values: readonly number[]): { mean: number; sd: number; median: number } {
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return { mean, sd, median };
}

const pick = (days: readonly RecoveryInput[], from: IsoDate, to: IsoDate, key: 'sleepMin' | 'restingHr' | 'perf') =>
  days.filter((d) => d.date >= from && d.date <= to).flatMap((d) => (d[key] === null ? [] : [d[key] as number]));

/** Your own normal over [from, to]: median sleep, mean resting HR and mean training performance. */
export function baselineFor(days: readonly RecoveryInput[], from: IsoDate, to: IsoDate): Baseline {
  const sleep = pick(days, from, to, 'sleepMin');
  const rhr = pick(days, from, to, 'restingHr');
  const perf = pick(days, from, to, 'perf');
  const s = sleep.length >= MIN_BASELINE_DAYS ? stats(sleep) : null;
  const r = rhr.length >= MIN_BASELINE_DAYS ? stats(rhr) : null;
  const p = perf.length >= MIN_BASELINE_PERF ? stats(perf) : null;
  return {
    sleepMin: s?.median ?? null,
    restingHr: r?.mean ?? null,
    perf: p?.mean ?? null,
    sleepSd: Math.max(SLEEP_SD_FLOOR, s?.sd ?? 0),
    rhrSd: Math.max(RHR_SD_FLOOR, r?.sd ?? 0),
    perfSd: Math.max(PERF_SD_FLOOR, p?.sd ?? 0),
  };
}

const mean = (values: readonly number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);

/**
 * Where your normal day lands on the 0–100 scale. Like WHOOP's percent, a
 * typical day reads mid-60s, so 75+ is a genuinely good day (about one in
 * four) and below 50 a clearly bad one (about one in six).
 */
export const RECOVERY_NORMAL = 65;
/** Points per standard deviation from your normal. */
const RECOVERY_POINTS_PER_SD = 15;

export type RecoverySignal = 'sleep' | 'rhr' | 'perf';

export interface RecoveryScore {
  date: IsoDate;
  /** 0–100, RECOVERY_NORMAL = your normal; null without any usable signal. */
  score: number | null;
  /** Last night's sleep vs your normal, minutes. */
  sleepDeltaMin: number | null;
  /** Today's resting HR vs your normal, bpm (positive = worse). */
  rhrDelta: number | null;
  /** This week's training vs your normal, % (negative = worse). */
  perfDeltaPct: number | null;
  /** How many points each signal moved the score from your normal. */
  drivers: { signal: RecoverySignal; points: number }[];
}

/**
 * Daily recovery: each signal compared with your previous 30 days, in
 * standard deviations (better sleep, lower resting HR and stronger lifts
 * all push it up), averaged and mapped to 0–100 around RECOVERY_NORMAL.
 */
export function recoveryScore(days: readonly RecoveryInput[], date: IsoDate): RecoveryScore {
  const base = baselineFor(days, addDays(date, -30), addDays(date, -1));
  const today = days.find((d) => d.date === date);
  const perfWeek = mean(pick(days, addDays(date, -6), date, 'perf'));

  const zs: { signal: RecoverySignal; z: number }[] = [];
  let sleepDeltaMin: number | null = null;
  let rhrDelta: number | null = null;
  let perfDeltaPct: number | null = null;
  if (today?.sleepMin != null && base.sleepMin !== null) {
    sleepDeltaMin = today.sleepMin - base.sleepMin;
    zs.push({ signal: 'sleep', z: sleepDeltaMin / base.sleepSd });
  }
  if (today?.restingHr != null && base.restingHr !== null) {
    rhrDelta = today.restingHr - base.restingHr;
    zs.push({ signal: 'rhr', z: -rhrDelta / base.rhrSd });
  }
  if (perfWeek !== null && base.perf !== null) {
    perfDeltaPct = (perfWeek / base.perf - 1) * 100;
    zs.push({ signal: 'perf', z: (perfWeek - base.perf) / base.perfSd });
  }
  const z = mean(zs.map((s) => s.z));
  return {
    date,
    score: z === null ? null : Math.round(Math.min(100, Math.max(0, RECOVERY_NORMAL + RECOVERY_POINTS_PER_SD * z))),
    sleepDeltaMin,
    rhrDelta,
    perfDeltaPct,
    drivers: zs.map((s) => ({ signal: s.signal, points: (RECOVERY_POINTS_PER_SD * s.z) / zs.length })),
  };
}

export const DELOAD_THRESHOLDS = { sleepMin: -20, rhr: 2, perfPct: -2, worseDays: 5 };

export interface DeloadCheck {
  suggest: boolean;
  sleepDeltaMin: number;
  rhrDelta: number;
  perfDeltaPct: number;
  /** Days in the last 7 with both less sleep and a higher resting HR than normal. */
  worseDays: number;
}

/**
 * Suggests a deload week when, over the last 7 days compared with the 30
 * days before them, sleep is down, resting HR is up and training is
 * weaker, all together and on most days. Null when a signal is missing.
 */
export function deloadCheck(days: readonly RecoveryInput[], date: IsoDate): DeloadCheck | null {
  const weekStart = addDays(date, -6);
  const base = baselineFor(days, addDays(weekStart, -30), addDays(weekStart, -1));
  const sleep = mean(pick(days, weekStart, date, 'sleepMin'));
  const rhr = mean(pick(days, weekStart, date, 'restingHr'));
  const perfValues = pick(days, weekStart, date, 'perf');
  const perf = perfValues.length >= 2 ? mean(perfValues) : null;
  if (sleep === null || rhr === null || perf === null || base.sleepMin === null || base.restingHr === null || base.perf === null) {
    return null;
  }

  const sleepDeltaMin = sleep - base.sleepMin;
  const rhrDelta = rhr - base.restingHr;
  const perfDeltaPct = (perf / base.perf - 1) * 100;
  const worseDays = days.filter(
    (d) =>
      d.date >= weekStart &&
      d.date <= date &&
      d.sleepMin !== null &&
      d.restingHr !== null &&
      d.sleepMin < (base.sleepMin ?? 0) &&
      d.restingHr > (base.restingHr ?? 0),
  ).length;
  const t = DELOAD_THRESHOLDS;

  return {
    suggest:
      sleepDeltaMin <= t.sleepMin && rhrDelta >= t.rhr && perfDeltaPct <= t.perfPct && worseDays >= t.worseDays,
    sleepDeltaMin,
    rhrDelta,
    perfDeltaPct,
    worseDays,
  };
}
