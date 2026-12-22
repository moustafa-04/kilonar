import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { FuelCheck } from '@/core/modules/types';

import { groupSeries, type Session } from './strength';

/** A main exercise: done this many times in the last 8 weeks, the latest within 3 weeks. */
const RECENT_DAYS = 56;
const MIN_SESSIONS = 4;
const ACTIVE_DAYS = 21;
/** Sessions in a row without progress that make a plateau. */
export const PLATEAU_SESSIONS = 3;
/** A new best must beat the old one by this much, or it's noise. */
const MIN_GAIN = 0.005;

/** Better than everything before it: a higher e1RM, or more reps or volume than ever at the same top weight. */
function improved(session: Session, before: readonly Session[]): boolean {
  const best = Math.max(0, ...before.map((s) => s.bestE1rm ?? 0));
  if ((session.bestE1rm ?? 0) > best * (1 + MIN_GAIN)) return true;
  const top = session.top;
  const sameWeight = top ? before.filter((s) => s.top?.weightKg === top.weightKg) : [];
  if (!top || sameWeight.length === 0) return false;
  return (
    top.reps > Math.max(...sameWeight.map((s) => s.top?.reps ?? 0)) ||
    session.tonnageKg > Math.max(...sameWeight.map((s) => s.tonnageKg)) * (1 + MIN_GAIN)
  );
}

export interface Plateau {
  exercise: string;
  variant: string;
  /** Sessions in a row without progress, 3 or more. */
  stalled: number;
  /** The first and last of them. */
  from: IsoDate;
  to: IsoDate;
  /** The best e1RM before the stall, and the latest. */
  bestE1rm: number;
  lastE1rm: number;
  /** The latest top set. */
  top: { weightKg: number; reps: number } | null;
}

/** Each exercise and machine that hasn't moved in its last 3 sessions or more. */
export function findPlateaus(sessions: readonly Session[], date: IsoDate): Plateau[] {
  const from = addDays(date, -(RECENT_DAYS - 1));
  const plateaus: Plateau[] = [];
  for (const series of groupSeries(sessions.filter((s) => s.bestE1rm !== null && s.date <= date)).values()) {
    const recent = series.filter((s) => s.date >= from);
    const last = recent.at(-1);
    if (!last || recent.length < MIN_SESSIONS || daysBetween(last.date, date) > ACTIVE_DAYS) continue;
    let stalled = 0;
    for (let i = recent.length - 1; i >= 1; i--) {
      if (improved(recent[i] as Session, recent.slice(0, i))) break;
      stalled++;
    }
    if (stalled < PLATEAU_SESSIONS) continue;
    const before = recent.slice(0, recent.length - stalled);
    plateaus.push({
      exercise: last.exercise,
      variant: last.variant,
      stalled,
      from: recent[recent.length - stalled]?.date ?? last.date,
      to: last.date,
      bestE1rm: Math.max(...before.map((s) => s.bestE1rm ?? 0)),
      lastE1rm: last.bestE1rm ?? 0,
      top: last.top,
    });
  }
  return plateaus.sort((a, b) => b.stalled - a.stalled || (a.to < b.to ? 1 : -1));
}

export type PlateauKind = 'fuel' | 'training' | 'unknown';
export type FuelReason = 'kcal' | 'protein' | 'recovery';
export type TrainingFix = 'deload' | 'heavier' | 'lighter' | 'micro';

export interface Diagnosis {
  kind: PlateauKind;
  /** What fell short, for a fuel plateau. */
  reasons: FuelReason[];
  /** What to try next session, for a training plateau. */
  fix: TrainingFix | null;
}

/** Where the reasons of a fuel plateau lie; null for the other kinds. */
export type PlateauWhy = 'food' | 'recovery' | 'both';

export function plateauWhy({ reasons }: Diagnosis): PlateauWhy | null {
  const recovery = reasons.includes('recovery');
  if (reasons.some((r) => r !== 'recovery')) return recovery ? 'both' : 'food';
  return recovery ? 'recovery' : null;
}

/** Fuel and recovery that fall short of these explain a plateau before the training does. */
export const FUEL_LIMITS = { kcalRatio: 0.9, proteinGPerKg: 1.6, strainedShare: 1 / 3, compliance: 0.85 } as const;

/**
 * Fuel or training? Over the stalled sessions: calories more than 10% under
 * the target, protein under 1.6 g/kg, or a third of the days strained by
 * resting HR and sleep point to fuel or recovery. Otherwise, with food
 * logged on at least half the days, it's the training itself.
 */
export function diagnose(plateau: Plateau, check: FuelCheck | null): Diagnosis {
  const reasons: FuelReason[] = [];
  if (check?.kcalRatio != null && check.kcalRatio < FUEL_LIMITS.kcalRatio) reasons.push('kcal');
  if (check?.proteinGPerKg != null && check.proteinGPerKg < FUEL_LIMITS.proteinGPerKg) reasons.push('protein');
  if (check && check.judgedDays > 0 && check.strainedDays / check.judgedDays >= FUEL_LIMITS.strainedShare) reasons.push('recovery');
  if (reasons.length > 0) return { kind: 'fuel', reasons, fix: null };
  if (!check || check.loggedDays * 2 < check.days) return { kind: 'unknown', reasons: [], fix: null };
  return { kind: 'training', reasons: [], fix: trainingFix(plateau) };
}

/** Long stalls get a lighter week; otherwise the rep range decides how to change the load. */
function trainingFix(p: Plateau): TrainingFix {
  if (p.stalled >= 5) return 'deload';
  const reps = p.top?.reps ?? 0;
  if (reps >= 12) return 'heavier';
  if (reps > 0 && reps <= 6) return 'lighter';
  return 'micro';
}
