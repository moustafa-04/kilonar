import type { IsoDate } from '@/core/dates';

import { e1rm, isWorkingSet, type SetRow, variantOf } from './strength';

/** Thresholds for plans, adherence and the next-weight suggestion, in one place. */
export const PROGRESSION = {
  /** A session under this share of its plan fell well short. */
  shortBelow: 0.8,
  /** Under this share, the next session is told to finish the plan first. */
  finishBelow: 0.99,
  /** Every target hit this many sessions in a row earns the next step. */
  hitStreak: 2,
  /** A weight step bigger than this share of the load is too big a jump: add a rep instead. */
  maxStepShare: 0.15,
  /** Weight steps learned from history are kept within these bounds (kg). */
  minStepKg: 0.5,
  maxStepKg: 10,
} as const;

export interface WorkSet {
  weightKg: number | null;
  reps: number | null;
}

/** One exercise in one workout: its working sets, in order. Same-day workouts stay apart (unlike strength sessions). */
export interface ExerciseSession {
  workoutStart: string;
  date: IsoDate;
  exercise: string;
  /** The workout's title (see variantOf): the kind of workout the series belongs to. */
  variant: string;
  sets: WorkSet[];
}

/** Working sets grouped per workout and exercise, oldest workout first. */
export function exerciseSessions(rows: readonly SetRow[]): ExerciseSession[] {
  const byKey = new Map<string, ExerciseSession & { order: number }>();
  const sorted = [...rows].sort((a, b) =>
    a.workoutStart === b.workoutStart ? a.setIndex - b.setIndex : a.workoutStart < b.workoutStart ? -1 : 1,
  );
  let order = 0;
  for (const r of sorted) {
    if (!isWorkingSet(r)) continue;
    const key = `${r.workoutStart}|${r.exercise}`;
    let session = byKey.get(key);
    if (!session) {
      session = {
        workoutStart: r.workoutStart,
        date: r.date,
        exercise: r.exercise,
        variant: variantOf(r.title),
        sets: [],
        order: order++,
      };
      byKey.set(key, session);
    }
    session.sets.push({ weightKg: r.weightKg, reps: r.reps });
  }
  return [...byKey.values()]
    .sort((a, b) => (a.workoutStart === b.workoutStart ? a.order - b.order : a.workoutStart < b.workoutStart ? -1 : 1))
    .map(({ order: _order, ...s }) => s);
}

/** The same exercise in the same kind of workout: what a session is compared with. */
export const seriesOf = (s: Pick<ExerciseSession, 'exercise' | 'variant'>) => `${s.exercise}|${s.variant}`;

/** What a session had to match: the previous one of its series. */
export interface Plan {
  sets: WorkSet[];
  /** That session's date. */
  previousDate: IsoDate;
}

/** Every session with its plan, walking each series oldest first (`sessions` as exerciseSessions gives them). */
export function withPlans(sessions: readonly ExerciseSession[]): { session: ExerciseSession; plan: Plan | null }[] {
  const latest = new Map<string, ExerciseSession>();
  return sessions.map((session) => {
    const key = seriesOf(session);
    const previous = latest.get(key);
    if (session.sets.some((s) => s.reps !== null)) latest.set(key, session);
    return { session, plan: previous ? { sets: previous.sets, previousDate: previous.date } : null };
  });
}

export interface Adherence {
  /**
   * Share of the plan done, set by set in order: each target set scores its
   * strength equivalent (e1RM of what was lifted over the target's, at most
   * 1), so a heavier set with fewer reps isn't "short"; reps alone without
   * a weight; a missing set 0. Averaged: 1 = all of it.
   */
  completion: number;
  /** Strictly every target set at its weight or more for its reps or more (what earns the next step). */
  hitAll: boolean;
  doneSets: number;
  targetSets: number;
  /** Target sets with no set done in their place. */
  missedSets: number;
}

/** How a session went against its plan. Null when the plan has no reps to judge. */
export function adherence(plan: readonly WorkSet[], done: readonly WorkSet[]): Adherence | null {
  let score = 0;
  let hitAll = true;
  let judged = 0;
  let missedSets = 0;
  plan.forEach((target, i) => {
    if (target.reps === null || target.reps <= 0) return;
    judged++;
    const actual = done[i];
    if (!actual || actual.reps === null || actual.reps <= 0) {
      missedSets++;
      hitAll = false;
      return;
    }
    const weighted = target.weightKg !== null && target.weightKg > 0;
    const goal = weighted ? e1rm(target.weightKg, target.reps) : null;
    const lifted = weighted ? e1rm(actual.weightKg, actual.reps) : null;
    score += Math.min(1, goal !== null ? (lifted ?? 0) / goal : actual.reps / target.reps);
    const weightOk = !weighted || (actual.weightKg ?? 0) >= (target.weightKg ?? 0) - 0.01;
    if (!weightOk || actual.reps < target.reps) hitAll = false;
  });
  if (judged === 0) return null;
  return { completion: score / judged, hitAll, doneSets: done.length, targetSets: judged, missedSets };
}

/**
 * The smallest weight step this exercise has used (the gap between two
 * loads ever lifted), so a 7 kg cable stack isn't told to add 2.5 kg.
 * Without two loads yet: a guess from the equipment in the exercise's name.
 */
export function weightStep(history: readonly ExerciseSession[], exercise: string): number {
  const loads = [...new Set(history.flatMap((h) => h.sets.flatMap((s) => (s.weightKg && s.weightKg > 0 ? [s.weightKg] : []))))].sort(
    (a, b) => a - b,
  );
  let step = Infinity;
  for (let i = 1; i < loads.length; i++) {
    const gap = Math.round(((loads[i] ?? 0) - (loads[i - 1] ?? 0)) * 2) / 2;
    if (gap >= PROGRESSION.minStepKg && gap < step) step = gap;
  }
  if (Number.isFinite(step)) return Math.min(step, PROGRESSION.maxStepKg);
  if (/barbell|smith/i.test(exercise)) return 2.5;
  if (/dumbbell/i.test(exercise)) return 2;
  if (/machine|cable/i.test(exercise)) return 5;
  return 2.5;
}

export type NextStep =
  /** Every target hit twice in a row: go up by one step, same reps. */
  | { kind: 'weight'; weightKg: number; reps: number; stepKg: number }
  /** Hit twice, but the next step is too big a jump (or no weight): one more rep at the same load. */
  | { kind: 'reps'; weightKg: number | null; reps: number }
  /** Not yet: do these sets (see RepeatReason). */
  | { kind: 'repeat'; sets: WorkSet[]; reason: RepeatReason };

/**
 * finish: the plan wasn't done (missing sets or weaker ones): the missing
 * part, keeping whatever was lifted heavier. confirm: done once, do it again.
 * heavier: went over the plan's weight with fewer reps: hold that load.
 * first: nothing to judge against yet.
 */
export type RepeatReason = 'finish' | 'confirm' | 'heavier' | 'first';

export interface Suggestion {
  exercise: string;
  variant: string;
  last: ExerciseSession;
  step: NextStep;
  /** Sessions in a row, up to the last, that hit their whole plan. */
  streak: number;
}

/** The heaviest working set of a session (more reps breaks a tie). */
export function topSet(sets: readonly WorkSet[]): WorkSet | null {
  let top: WorkSet | null = null;
  for (const s of sets) {
    if (s.reps === null) continue;
    if (!top || (s.weightKg ?? 0) > (top.weightKg ?? 0) || ((s.weightKg ?? 0) === (top.weightKg ?? 0) && s.reps > (top.reps ?? 0))) top = s;
  }
  return top;
}

const strength = (s: WorkSet) => (s.weightKg !== null && s.weightKg > 0 ? (e1rm(s.weightKg, s.reps) ?? 0) : (s.reps ?? 0));

/** Set by set, the stronger of the plan and what was done; plan sets with nothing done in their place stay. */
export function finishSets(plan: readonly WorkSet[], done: readonly WorkSet[]): WorkSet[] {
  const merged = plan.map((p, i) => {
    const d = done[i];
    return d && d.reps !== null && d.reps > 0 && strength(d) >= strength(p) ? d : p;
  });
  return [...merged, ...done.slice(plan.length)];
}

/**
 * The next session of one series (oldest first, each with its plan):
 * double progression. When every target set was done twice in a row, add
 * the usual weight step (or a rep, if that step is over 15% of the load);
 * otherwise finish the plan, or repeat last time once more (see RepeatReason).
 */
export function suggestNext(series: readonly { session: ExerciseSession; plan: Plan | null }[]): Suggestion | null {
  const last = series.at(-1);
  if (!last) return null;
  const top = topSet(last.session.sets);
  if (!top || top.reps === null) return null;

  let streak = 0;
  for (let i = series.length - 1; i >= 0; i--) {
    const entry = series[i];
    const result = entry?.plan ? adherence(entry.plan.sets, entry.session.sets) : null;
    if (!result?.hitAll) break;
    streak++;
  }

  const base = { exercise: last.session.exercise, variant: last.session.variant, last: last.session, streak };
  if (streak >= PROGRESSION.hitStreak) {
    const weight = top.weightKg;
    const step = weightStep(
      series.map((s) => s.session),
      last.session.exercise,
    );
    // The reps every set at the top load reached: the floor to keep at the new weight.
    const reps = Math.min(...last.session.sets.flatMap((s) => (s.weightKg === top.weightKg && s.reps !== null ? [s.reps] : [])));
    if (weight !== null && weight > 0 && step / weight <= PROGRESSION.maxStepShare) {
      return { ...base, step: { kind: 'weight', weightKg: Math.round((weight + step) * 2) / 2, reps, stepKg: step } };
    }
    return { ...base, step: { kind: 'reps', weightKg: weight, reps: reps + 1 } };
  }
  const result = last.plan ? adherence(last.plan.sets, last.session.sets) : null;
  const repeat = (sets: WorkSet[], reason: RepeatReason): Suggestion => ({ ...base, step: { kind: 'repeat', sets, reason } });
  if (!last.plan || !result) return repeat(last.session.sets, 'first');
  if (streak > 0) return repeat(last.session.sets, 'confirm');
  if (result.completion < PROGRESSION.finishBelow) return repeat(finishSets(last.plan.sets, last.session.sets), 'finish');
  return repeat(last.session.sets, 'heavier');
}

export interface ExerciseChange {
  exercise: string;
  now: { top: WorkSet | null; e1rm: number | null; volumeKg: number };
  before: { top: WorkSet | null; e1rm: number | null; volumeKg: number } | null;
  /** % change of the best e1RM and of the volume (weight × reps); null when there is nothing to compare. */
  e1rmPct: number | null;
  volumePct: number | null;
}

const summary = (sets: readonly WorkSet[]) => {
  let best: number | null = null;
  let volumeKg = 0;
  for (const s of sets) {
    const est = e1rm(s.weightKg, s.reps);
    if (est !== null && (best === null || est > best)) best = est;
    volumeKg += (s.weightKg ?? 0) * (s.reps ?? 0);
  }
  return { top: topSet(sets), e1rm: best, volumeKg };
};

const pct = (now: number | null, before: number | null) => (now !== null && before !== null && before > 0 ? (now / before - 1) * 100 : null);

/** Each exercise of a workout next to the same exercise in the previous workout of the same kind. */
export function compareWorkouts(now: readonly ExerciseSession[], before: readonly ExerciseSession[]): ExerciseChange[] {
  return now.map((s) => {
    const then = before.find((b) => b.exercise === s.exercise);
    const a = summary(s.sets);
    const b = then ? summary(then.sets) : null;
    return {
      exercise: s.exercise,
      now: a,
      before: b,
      e1rmPct: b ? pct(a.e1rm, b.e1rm) : null,
      volumePct: b ? pct(a.volumeKg, b.volumeKg) : null,
    };
  });
}
