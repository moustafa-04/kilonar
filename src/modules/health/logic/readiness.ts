import { addDays, type IsoDate } from '@/core/dates';
import type { TrainingSignal } from '@/core/modules/types';

import type { RecoveryScore, RecoverySignal } from './recovery';

export type Readiness = 'peak' | 'moderate' | 'strained';

/** Recovery bands: ≥ 75 push, 50–74 hold, < 50 back off. */
export const READINESS_BANDS = { peak: 75, moderate: 50 };

export function readinessFor(score: number): Readiness {
  if (score >= READINESS_BANDS.peak) return 'peak';
  return score >= READINESS_BANDS.moderate ? 'moderate' : 'strained';
}

/** Below this a day is low enough to ask why: more than a third of a usual swing under your normal (65). */
const EXPLAIN_BELOW_SCORE = 60;
/** A signal pulling the score down by less than this is not the reason. */
const MIN_REASON_POINTS = 2;

export interface RecoveryReason {
  signal: RecoverySignal;
  /** How far from your normal: minutes of sleep, bpm or % of training, always positive. */
  amount: number;
}

/**
 * What pulled a low recovery down, the biggest first. Empty on a good day,
 * or without a score. Only signals that actually lowered it are named, so a
 * good night's sleep is never blamed for a high resting heart rate.
 */
export function recoveryReasons(r: RecoveryScore): RecoveryReason[] {
  if (r.score === null || r.score >= EXPLAIN_BELOW_SCORE) return [];
  const down = r.drivers.filter((d) => d.points < 0).sort((a, b) => a.points - b.points);
  const clear = down.filter((d) => d.points <= -MIN_REASON_POINTS);
  const amounts: Record<RecoverySignal, number | null> = {
    sleep: r.sleepDeltaMin,
    rhr: r.rhrDelta,
    perf: r.perfDeltaPct,
  };
  return (clear.length > 0 ? clear : down.slice(0, 1)).map((d) => ({
    signal: d.signal,
    amount: Math.abs(amounts[d.signal] ?? 0),
  }));
}

export const SMART_DELOAD = {
  /** Recovery below this … */
  score: 55,
  /** … this many days in a row (today included) … */
  days: 4,
  /** … and this many training sessions in a row without beating the recent best. */
  sessions: 2,
  /** Sessions older than this don't count: a long break is not a plateau. */
  maxSessionAgeDays: 14,
};

export interface SmartDeload {
  /** Recovery scores of the low streak, oldest first. */
  scores: number[];
  /** Each session's main-lift e1RM vs the best of the 4 weeks before it, % (≤ 0 = no progress). */
  sessionsPct: number[];
}

/**
 * Suggests a deload when recovery has stayed below 55 for 4 days in a row
 * and the last two sessions didn't beat the recent best (e1RM flat or
 * down). A day without a score breaks the streak, so missing data never
 * triggers it.
 */
export function smartDeload(
  history: readonly RecoveryScore[],
  signals: readonly TrainingSignal[],
  date: IsoDate,
): SmartDeload | null {
  const t = SMART_DELOAD;
  const scores: number[] = [];
  for (let i = t.days - 1; i >= 0; i--) {
    const score = history.find((h) => h.date === addDays(date, -i))?.score ?? null;
    if (score === null || score >= t.score) return null;
    scores.push(score);
  }

  const recent = signals.filter((s) => s.date <= date && s.date >= addDays(date, -t.maxSessionAgeDays)).slice(-t.sessions);
  if (recent.length < t.sessions || recent.some((s) => s.index > 1 + 1e-9)) return null;
  return { scores, sessionsPct: recent.map((s) => (s.index - 1) * 100) };
}
