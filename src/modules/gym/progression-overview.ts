import { addDays, type IsoDate, weekdayOf } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { planWorkout, type WorkoutRecord } from './logic/next-workout';
import {
  adherence,
  type Adherence,
  compareWorkouts,
  type ExerciseChange,
  type ExerciseSession,
  exerciseSessions,
  type Plan,
  PROGRESSION,
  type Suggestion,
  suggestNext,
  withPlans,
} from './logic/progression';
import { type SetRow, variantOf } from './logic/strength';
import type { StoredSet } from './logic/workout-draft';
import { listSetRows } from './repo/gym-repo';
import { loadWorkout } from './repo/workouts-repo';
import { GYM_WORKOUTS } from './tables';

/** Enough history for weight steps and the previous session of every series. */
const HISTORY_DAYS = 180;
/** The review covers the week up to the latest workout. */
const REVIEW_DAYS = 7;
/** How far ahead the next workout is looked for. */
const AHEAD_DAYS = 7;
/** The latest week stands in for the schedule only while it is this recent. */
const LATEST_WEEK_FRESH_DAYS = 14;

export interface ExerciseReview {
  session: ExerciseSession;
  plan: Plan | null;
  adherence: Adherence | null;
  /** Well short of the previous time (under PROGRESSION.shortBelow). */
  short: boolean;
  /** Against the same exercise in the previous workout of the same kind. */
  change: ExerciseChange | null;
}

export interface WorkoutReview {
  workoutStart: string;
  date: IsoDate;
  title: string;
  exercises: ExerciseReview[];
  /** Mean completion of the exercises done before; null when none was. */
  completion: number | null;
  /** The previous workout of the same kind, if any. */
  previousDate: IsoDate | null;
}

export interface NextWorkout {
  date: IsoDate;
  title: string;
  /** The latest workout under that title: what the next one starts from. */
  from: string;
  suggestions: Suggestion[];
}

export interface ProgressionOverview {
  /** The last week of logged workouts, newest first. */
  recent: WorkoutReview[];
  next: NextWorkout | null;
}

type Planned = ReturnType<typeof withPlans>[number];

/**
 * The last week of workouts, each exercise against its previous time, and
 * what to lift in the next planned workout.
 */
export async function loadProgression(db: Db, date: IsoDate): Promise<ProgressionOverview> {
  const from = addDays(date, -HISTORY_DAYS);
  const [rows, workoutRows] = await Promise.all([
    listSetRows(db, { from }),
    db.all<{ start_time: string; end_time: string | null; date: string; title: string }>(
      `SELECT start_time, end_time, date, title FROM ${GYM_WORKOUTS} WHERE date >= ? AND date <= ? ORDER BY start_time`,
      [from, date],
    ),
  ]);
  const known = rows.filter((r) => r.date <= date);
  const planned = withPlans(exerciseSessions(known));
  const workouts: WorkoutRecord[] = workoutRows.map((w) => ({ start: w.start_time, end: w.end_time, date: w.date, title: w.title }));

  const of = (start: string) => planned.filter((p) => p.session.workoutStart === start);
  const sameKind = (a: WorkoutRecord, b: WorkoutRecord) => variantOf(a.title) !== '' && variantOf(a.title) === variantOf(b.title);

  const latest = workouts.at(-1);
  const recent: WorkoutReview[] = latest
    ? workouts
        .filter((w) => w.date > addDays(latest.date, -REVIEW_DAYS))
        .reverse()
        .flatMap((w) => {
          const now = of(w.start);
          if (now.length === 0) return [];
          const previous = workouts.filter((p) => p.start < w.start && sameKind(p, w) && of(p.start).length > 0).at(-1);
          const changes = previous
            ? compareWorkouts(
                now.map((p) => p.session),
                of(previous.start).map((p) => p.session),
              )
            : [];
          const exercises = now.map(({ session, plan }): ExerciseReview => {
            const result = plan ? adherence(plan.sets, session.sets) : null;
            return {
              session,
              plan,
              adherence: result,
              short: result !== null && result.completion < PROGRESSION.shortBelow,
              change: changes.find((c) => c.exercise === session.exercise) ?? null,
            };
          });
          const judged = exercises.flatMap((e) => (e.adherence ? [e.adherence.completion] : []));
          return [
            {
              workoutStart: w.start,
              date: w.date,
              title: w.title,
              exercises,
              completion: judged.length ? judged.reduce((s, c) => s + c, 0) / judged.length : null,
              previousDate: previous?.date ?? null,
            },
          ];
        })
    : [];

  return { recent, next: nextWorkout(date, workouts, known, planned) };
}

/** The next planned training day within a week, with a suggestion for each exercise of the last workout of its kind. */
function nextWorkout(date: IsoDate, workouts: readonly WorkoutRecord[], rows: readonly SetRow[], planned: readonly Planned[]): NextWorkout | null {
  // When the schedule isn't settled yet (new here, or back after a break), the latest week is the plan.
  const latest = workouts.at(-1)?.date;
  const latestWeek =
    latest && latest >= addDays(date, -LATEST_WEEK_FRESH_DAYS) ? workouts.filter((w) => w.date > addDays(latest, -7)) : [];
  for (let d = date; d < addDays(date, AHEAD_DAYS); d = addDays(d, 1)) {
    if (workouts.some((w) => w.date === d)) continue;
    const plan = planWorkout(workouts, rows, d);
    const title =
      (plan?.trainingDay ? plan.title : null) ??
      latestWeek.map((w) => variantOf(w.title)).find((t, i) => t !== '' && weekdayOf(latestWeek[i]?.date ?? d) === weekdayOf(d)) ??
      null;
    if (!title) continue;

    const last = [...workouts].reverse().find((w) => variantOf(w.title) === title);
    if (!last) continue;
    const exercises = planned.filter((p) => p.session.workoutStart === last.start).map((p) => p.session.exercise);
    const suggestions = exercises.flatMap(
      (exercise) => suggestNext(planned.filter((p) => p.session.exercise === exercise && p.session.variant === title)) ?? [],
    );
    return suggestions.length > 0 ? { date: d, title, from: last.start, suggestions } : null;
  }
  return null;
}

/** An exercise as it was done last time, for the logger. */
export interface LastTime {
  date: IsoDate;
  /** Every set as stored, warm-ups too. */
  sets: StoredSet[];
  /** What to lift now; null for holds, which have no repetitions. */
  suggestion: Suggestion | null;
}

/**
 * How each exercise went before a workout: in the last workout of the same
 * kind that had it, else in the latest one with it. Exercises never done
 * are absent.
 */
export async function loadLastTimes(db: Db, exercises: readonly string[], title: string, before: string): Promise<Map<string, LastTime>> {
  const variant = variantOf(title);
  const found = await Promise.all(
    [...new Set(exercises)].map(async (exercise): Promise<[string, LastTime][]> => {
      const sessions = exerciseSessions((await listSetRows(db, { exercise })).filter((r) => r.workoutStart < before));
      const last = sessions.filter((s) => s.variant === variant).at(-1) ?? sessions.at(-1);
      if (!last) return [];
      const stored = (await loadWorkout(db, last.workoutStart))?.exercises.find((e) => e.name === exercise);
      const suggestion = suggestNext(withPlans(sessions.filter((s) => s.variant === last.variant)));
      return [[exercise, { date: last.date, sets: stored?.sets ?? [], suggestion }]];
    }),
  );
  return new Map(found.flat());
}
