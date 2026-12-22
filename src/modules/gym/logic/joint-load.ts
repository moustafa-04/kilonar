import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import { type Joint, jointLoadOf, JOINTS } from './joint-matrix';
import { e1rm, type SetRow } from './strength';

/** Hours for a joint's load to halve: the lower back recovers more slowly than the rest. */
export const HALF_LIFE_HOURS: Readonly<Record<Joint, number>> = { lumbar: 48, shoulder: 36, elbow: 36, knee: 36 };
/** Older sets have decayed to almost nothing (9% at a 48-hour half-life). */
export const WINDOW_DAYS = 7;
/** A set's intensity is its e1RM against the exercise's best over this long. */
const INTENSITY_DAYS = 56;
/** For a set without weight and reps to estimate from. */
const DEFAULT_INTENSITY = 0.75;
/** The usual week's peak is read over this long. */
const REFERENCE_DAYS = 56;
/** Fewer days of log, or fewer sessions in the reference, and "usual" means little. */
export const MIN_HISTORY_DAYS = 28;
export const MIN_SESSIONS = 4;
/** The usual week's peak reads 50%: yellow from 1.1× it, red from 1.6×. */
export const USUAL_PEAK_PCT = 50;
export const LOAD_ZONES = { moderate: 55, high: 80 } as const;

export type LoadZone = 'safe' | 'moderate' | 'high';

export function loadZone(pct: number): LoadZone {
  if (pct > LOAD_ZONES.high) return 'high';
  return pct >= LOAD_ZONES.moderate ? 'moderate' : 'safe';
}

/** One working set with when it happened and what it put on each joint. */
export interface LoadedSet {
  exercise: string;
  date: IsoDate;
  /** Epoch ms of the session's start. */
  at: number;
  load: Record<Joint, number>;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Local 'YYYY-MM-DDTHH:MM' as epoch ms in the phone's time zone. */
function localMs(local: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).getTime() : NaN;
}

/**
 * Working sets with their joint load: the exercise's coefficients times the
 * set's intensity, its e1RM against the exercise's best of the previous 8
 * weeks (that session included). A heavy top set counts near 1, a back-off set less.
 */
export function loadedSets(rows: readonly SetRow[]): LoadedSet[] {
  const working = rows
    .filter((r) => r.setType !== 'warmup')
    .map((r) => ({ row: r, estimate: e1rm(r.weightKg, r.reps), at: localMs(r.workoutStart) }))
    .filter((s) => Number.isFinite(s.at));
  const byExercise = new Map<string, { date: IsoDate; estimate: number }[]>();
  for (const s of working) {
    if (s.estimate === null) continue;
    const list = byExercise.get(s.row.exercise) ?? [];
    list.push({ date: s.row.date, estimate: s.estimate });
    byExercise.set(s.row.exercise, list);
  }
  return working.map(({ row, estimate, at }) => {
    let intensity = DEFAULT_INTENSITY;
    if (estimate !== null) {
      const from = addDays(row.date, -INTENSITY_DAYS);
      const best = Math.max(...(byExercise.get(row.exercise) ?? []).filter((e) => e.date >= from && e.date <= row.date).map((e) => e.estimate));
      intensity = best > 0 ? Math.min(1, estimate / best) : DEFAULT_INTENSITY;
    }
    const coefficients = jointLoadOf(row.exercise);
    const load = { lumbar: 0, shoulder: 0, elbow: 0, knee: 0 };
    for (const joint of JOINTS) load[joint] = coefficients[joint] * intensity;
    return { exercise: row.exercise, date: row.date, at, load };
  });
}

/** What is left at `at` of the last 7 days' load on a joint, each set halving every half-life. */
export function decayedLoad(sets: readonly LoadedSet[], joint: Joint, at: number): number {
  let sum = 0;
  for (const s of sets) {
    const age = at - s.at;
    if (age < 0 || age > WINDOW_DAYS * DAY_MS) continue;
    sum += s.load[joint] * 0.5 ** (age / HOUR_MS / HALF_LIFE_HOURS[joint]);
  }
  return sum;
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

export interface JointStatus {
  joint: Joint;
  /** Of the usual week's peak = 50%; may pass 100. */
  pct: number;
  zone: LoadZone;
}

/** How much of a joint's index one exercise makes up right now. */
export interface LoadSource {
  exercise: string;
  joint: Joint;
  pct: number;
}

export type JointRadar =
  | { ok: true; joints: JointStatus[]; sources: LoadSource[]; lastTrained: IsoDate | null }
  | { ok: false; /** More days of Hevy needed (0 when the days are there but the sessions aren't). */ needDays: number; needSessions: number };

/**
 * The hidden load on the lower back and the main joints now, against one's
 * own usual: the median of the last 8 weeks' highest points reads 50%. So a
 * normal week never alarms, while stacking load (deadlifts on a pull day,
 * two heavy back days running) climbs toward red.
 */
export function jointRadar(rows: readonly SetRow[], today: IsoDate, now: Date): JointRadar {
  const sets = loadedSets(rows).filter((s) => s.at <= now.getTime());
  const first = sets.reduce<IsoDate | null>((min, s) => (min === null || s.date < min ? s.date : min), null);
  const historyDays = first === null ? 0 : daysBetween(first, today);
  const referenceFrom = now.getTime() - REFERENCE_DAYS * DAY_MS;
  const sessions = [...new Set(sets.filter((s) => s.at >= referenceFrom).map((s) => s.at))];
  if (historyDays < MIN_HISTORY_DAYS || sessions.length < MIN_SESSIONS) {
    return { ok: false, needDays: Math.max(0, MIN_HISTORY_DAYS - historyDays), needSessions: Math.max(0, MIN_SESSIONS - sessions.length) };
  }

  // Each of the last 8 weeks' highest point, right after one of its sessions; the usual is their median.
  const usual = new Map<Joint, number>();
  for (const joint of JOINTS) {
    const weekPeaks = new Map<number, number>();
    for (const at of sessions) {
      const week = Math.floor((now.getTime() - at) / (7 * DAY_MS));
      weekPeaks.set(week, Math.max(weekPeaks.get(week) ?? 0, decayedLoad(sets, joint, at)));
    }
    const peaks = [...weekPeaks.values()].filter((p) => p > 0);
    usual.set(joint, peaks.length > 0 ? median(peaks) : 0);
  }
  const pctOf = (joint: Joint, value: number) => {
    const u = usual.get(joint) ?? 0;
    return u > 0 ? (value / u) * USUAL_PEAK_PCT : 0;
  };

  const joints = JOINTS.map((joint) => {
    const pct = pctOf(joint, decayedLoad(sets, joint, now.getTime()));
    return { joint, pct, zone: loadZone(pct) };
  });

  // Each exercise on the joint it loads most, with its share of that joint's index now; the three biggest.
  const byExercise = new Map<string, LoadedSet[]>();
  for (const s of sets) {
    const list = byExercise.get(s.exercise) ?? [];
    list.push(s);
    byExercise.set(s.exercise, list);
  }
  const sources = [...byExercise].flatMap(([exercise, list]) => {
    const loads = JOINTS.map((joint) => ({ joint, value: decayedLoad(list, joint, now.getTime()) }));
    const main = loads.sort((a, b) => b.value - a.value)[0];
    const pct = main ? pctOf(main.joint, main.value) : 0;
    return main && pct >= 1 ? [{ exercise, joint: main.joint, pct }] : [];
  });

  return {
    ok: true,
    joints,
    sources: sources.sort((a, b) => b.pct - a.pct).slice(0, 3),
    lastTrained: sets.reduce<IsoDate | null>((max, s) => (max === null || s.date > max ? s.date : max), null),
  };
}
