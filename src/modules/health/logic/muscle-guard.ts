import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { Program, UnreliableReason } from '../types';
import { STRENGTH_RULES } from './rules';

export const MUSCLE_GUARD = STRENGTH_RULES;

/** One session of a lift: its best set's estimated 1RM. */
export interface StrengthSession {
  date: IsoDate;
  /** The exercise within one kind of workout, each machine its own (see LiftSession). */
  series: string;
  /** Its name on screen. */
  label: string;
  /** A main compound lift. */
  main: boolean;
  e1rmKg: number;
}

/** The lifts followed: those picked, or with nothing picked the main lifts trained on the most days since `since`. */
export function trackedSeries(sessions: readonly StrengthSession[], since: IsoDate, picked: readonly string[] | null): string[] {
  if (picked !== null) return [...picked];
  const days = new Map<string, number>();
  for (const s of sessions) if (s.main && s.date >= since) days.set(s.series, (days.get(s.series) ?? 0) + 1);
  return [...days]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, STRENGTH_RULES.defaultLifts)
    .map(([series]) => series);
}

/** A day marked sick or short of sleep: its session says nothing about muscle. */
export function unreliableStrengthDays(marks: ReadonlyMap<IsoDate, readonly UnreliableReason[]>): Set<IsoDate> {
  const reasons: readonly UnreliableReason[] = STRENGTH_RULES.unreliableReasons;
  return new Set([...marks].filter(([, r]) => r.some((x) => reasons.includes(x))).map(([date]) => date));
}

/**
 * When the cut began: walking back from the running program through the cuts
 * before it and any short maintenance between them (a diet break, a trip).
 * Null when the running program isn't a cut.
 */
export function cutStart(programs: readonly Program[], current: Program | null): IsoDate | null {
  if (!current || current.type !== 'cut') return null;
  const sorted = [...programs].sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0));
  let i = sorted.findIndex((p) => p.id === current.id);
  if (i < 0) return current.startDate;
  let start = current.startDate;
  while (i > 0) {
    const [before, after] = [sorted[i - 1], sorted[i]];
    if (!before || !after || before.type === 'bulk') break;
    if (before.type === 'maintain' && daysBetween(before.startDate, after.startDate) > STRENGTH_RULES.maxBreakDays) break;
    if (before.type === 'cut') start = before.startDate;
    i--;
  }
  return start;
}

export interface LiftTrend {
  series: string;
  label: string;
  /** Mean e1RM over the two weeks before the cut, or of its first 3 sessions, kg; null without either. */
  baselineKg: number | null;
  /** Mean e1RM of the last 3 counted sessions, kg; null before a session in the cut. */
  nowKg: number | null;
  /** Change, %; null when either side is missing. */
  pct: number | null;
  /** Counted sessions since the cut began. */
  cutSessions: number;
}

export type StrengthLevel =
  /** Nothing to compare yet. */
  | 'noData'
  /** Within 5%. */
  | 'holding'
  /** Down more than 5%: think about more calories or a diet break. */
  | 'warn'
  /** Down more than 8%: add 150-200 kcal. */
  | 'strong';

export interface MuscleGuard {
  cutStart: IsoDate;
  daysIn: number;
  lifts: LiftTrend[];
  /** Mean change of the tracked lifts that compare, %. */
  pct: number | null;
  level: StrengthLevel;
  /** Sessions in the cut left out: on days marked sick or short of sleep. */
  skipped: IsoDate[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (values: readonly number[]) => values.reduce((s, v) => s + v, 0) / values.length;
const byDate = (a: StrengthSession, b: StrengthSession) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export function levelOf(pct: number | null): StrengthLevel {
  if (pct === null) return 'noData';
  if (-pct > STRENGTH_RULES.strongPct) return 'strong';
  if (-pct > STRENGTH_RULES.warnPct) return 'warn';
  return 'holding';
}

/**
 * One lift through the cut: the two weeks before it against the mean of the
 * last 3 counted sessions. With nothing trained before the cut, its own first
 * 3 sessions stand for "before", from the fourth on.
 */
function liftTrend(series: string, sessions: readonly StrengthSession[], start: IsoDate): LiftTrend {
  const counted = sessions.filter((s) => s.series === series).sort(byDate);
  const before = counted.filter((s) => s.date < start);
  const lastWeeks = before.filter((s) => s.date >= addDays(start, -STRENGTH_RULES.baselineDays));
  const fallback = before.filter((s) => s.date >= addDays(start, -STRENGTH_RULES.baselineFallbackDays)).slice(-STRENGTH_RULES.averageSessions);
  const inCut = counted.filter((s) => s.date >= start);
  const cutSessions = inCut.length;
  const firstInCut = cutSessions > STRENGTH_RULES.averageSessions ? inCut.slice(0, STRENGTH_RULES.averageSessions) : [];
  const base = lastWeeks.length > 0 ? lastWeeks : fallback.length > 0 ? fallback : firstInCut;
  const last = counted.slice(-STRENGTH_RULES.averageSessions);

  const baselineKg = base.length > 0 ? mean(base.map((s) => s.e1rmKg)) : null;
  const nowKg = cutSessions > 0 ? mean(last.map((s) => s.e1rmKg)) : null;
  return {
    series,
    label: counted.at(-1)?.label ?? series,
    baselineKg: baselineKg === null ? null : round1(baselineKg),
    nowKg: nowKg === null ? null : round1(nowKg),
    pct: baselineKg === null || nowKg === null ? null : round1(((nowKg - baselineKg) / baselineKg) * 100),
    cutSessions,
  };
}

/**
 * Is the cut taking muscle? For each tracked lift, the mean e1RM of its last
 * 3 sessions against its mean before the cut; the lifts' mean decides.
 * Sessions on days marked sick or short of sleep don't count, so a bad day
 * alone never raises the alert.
 */
export function muscleGuard(
  sessions: readonly StrengthSession[],
  tracked: readonly string[],
  start: IsoDate,
  date: IsoDate,
  unreliable: ReadonlySet<IsoDate>,
): MuscleGuard {
  const inRange = sessions.filter((s) => s.date <= date && s.e1rmKg > 0 && tracked.includes(s.series));
  const counted = inRange.filter((s) => !unreliable.has(s.date));
  const skipped = [...new Set(inRange.filter((s) => s.date >= start && unreliable.has(s.date)).map((s) => s.date))].sort();
  const lifts = tracked.map((series) => liftTrend(series, counted, start)).filter((l) => l.baselineKg !== null || l.nowKg !== null);
  const compared = lifts.flatMap((l) => (l.pct === null ? [] : [l.pct]));
  const pct = compared.length > 0 ? round1(mean(compared)) : null;
  return { cutStart: start, daysIn: daysBetween(start, date) + 1, lifts, pct, level: levelOf(pct), skipped };
}

export interface StrengthChart {
  /** The tracked lifts together, % from where the window starts: one point a training day. */
  strength: { date: IsoDate; pct: number }[];
  /** The weight trend, % from its first in the window. */
  weight: { date: IsoDate; pct: number }[];
}

/**
 * In a bulk: strength and weight side by side, each as % from where the
 * window starts, so the two lines share one axis. Rising weight with flat
 * strength is fat more than muscle. Lifts train on different days, so a day
 * moves the line by its own lifts' change (each lift's 3-session mean) shared
 * among all the lifts seen so far; a lift that starts later joins without a jump.
 */
export function strengthChart(
  sessions: readonly StrengthSession[],
  tracked: readonly string[],
  weights: readonly { date: IsoDate; kg: number }[],
  from: IsoDate,
  to: IsoDate,
  unreliable: ReadonlySet<IsoDate>,
): StrengthChart {
  const steps: { date: IsoDate; series: string; pct: number }[] = [];
  for (const series of tracked) {
    const counted = sessions.filter((s) => s.series === series && s.date <= to && s.e1rmKg > 0 && !unreliable.has(s.date)).sort(byDate);
    let first: number | null = null;
    counted.forEach((s, i) => {
      if (s.date < from) return;
      const avg = mean(counted.slice(Math.max(0, i - STRENGTH_RULES.averageSessions + 1), i + 1).map((x) => x.e1rmKg));
      first ??= avg;
      steps.push({ date: s.date, series, pct: ((avg - first) / first) * 100 });
    });
  }
  const latest = new Map<string, number>();
  const strength: { date: IsoDate; pct: number }[] = [];
  let together = 0;
  for (const day of [...new Set(steps.map((s) => s.date))].sort()) {
    const trained = steps.filter((s) => s.date === day);
    const moved = trained.reduce((sum, s) => sum + (latest.has(s.series) ? s.pct - (latest.get(s.series) ?? 0) : 0), 0);
    for (const s of trained) latest.set(s.series, s.pct);
    together += moved / latest.size;
    strength.push({ date: day, pct: round1(together) });
  }
  const window = weights.filter((w) => w.date >= from && w.date <= to);
  const firstKg = window[0]?.kg ?? null;
  const weight = firstKg === null ? [] : window.map((w) => ({ date: w.date, pct: round1(((w.kg - firstKg) / firstKg) * 100) }));
  return { strength, weight };
}
