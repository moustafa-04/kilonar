import { addDays, type IsoDate } from '@/core/dates';
import type { Db, SqlValue } from '@/core/db/types';
import type { LiftSession, LiftSet, PlannedWorkout, TrainingSignal, WorkoutWindow } from '@/core/modules/types';

import { isLifting, learnExercise, logKindOf, muscleOf } from '../catalog';
import { seriesLabel } from '../format';
import { importedThrough } from '../hevy/import';
import { planWorkout } from '../logic/next-workout';
import { dailyPerformance, MAIN_MUSCLES } from '../logic/performance';
import { buildSessions, e1rm, seriesKey, type SetRow, variantOf } from '../logic/strength';
import type { Muscle } from '../muscles';
import { gymSettings } from '../settings';
import { GYM_EXERCISES, GYM_SETS, GYM_WORKOUTS } from '../tables';

interface Row {
  workout_start: string;
  date: string;
  title: string;
  exercise: string;
  set_index: number;
  set_type: string;
  weight_kg: number | null;
  reps: number | null;
  duration_s: number | null;
}

/** Exercises added by hand, so the catalog knows their muscle. */
export async function loadAddedExercises(db: Db): Promise<{ name: string; muscle: Muscle }[]> {
  const rows = await db.all<{ name: string; muscle: Muscle }>(`SELECT name, muscle FROM ${GYM_EXERCISES} ORDER BY created_at`);
  for (const r of rows) learnExercise(r.name, r.muscle);
  return rows;
}

/**
 * Sets joined with their workout, in the order they were done; optionally
 * only one exercise, or only from a date. Cardio and stretching are left
 * out, and an assisted machine's help never counts as weight lifted.
 */
export async function listSetRows(db: Db, filter: { exercise?: string; from?: IsoDate } = {}): Promise<SetRow[]> {
  await loadAddedExercises(db);
  const where: string[] = [];
  const params: SqlValue[] = [];
  if (filter.exercise !== undefined) {
    where.push('s.exercise = ?');
    params.push(filter.exercise);
  }
  if (filter.from !== undefined) {
    where.push('w.date >= ?');
    params.push(filter.from);
  }
  const rows = await db.all<Row>(
    `SELECT s.workout_start, w.date, w.title, s.exercise, s.set_index, s.set_type, s.weight_kg, s.reps, s.duration_s
     FROM ${GYM_SETS} s JOIN ${GYM_WORKOUTS} w ON w.start_time = s.workout_start
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY s.workout_start, s.exercise_order, s.exercise, s.set_index`,
    params,
  );
  return rows
    .filter((r) => isLifting(r.exercise))
    .map((r) => {
      const assisted = logKindOf(r.exercise) === 'assisted';
      return {
        workoutStart: r.workout_start,
        date: r.date,
        title: r.title,
        exercise: r.exercise,
        setIndex: r.set_index,
        setType: r.set_type,
        weightKg: assisted ? null : r.weight_kg,
        assistKg: assisted ? r.weight_kg : null,
        reps: r.reps,
        durationS: r.duration_s,
      };
    });
}

/** Training logged in the app counts as "I log here" for this long. */
const LOGS_HERE_DAYS = 14;

/**
 * The last day whose training is fully known, so an empty day can be read as
 * a rest day. Logging in the app: everything up to yesterday, and today once
 * today's workout is in. From Hevy: up to the import (see importedThrough).
 * Null without either.
 */
export async function loadKnownThrough(db: Db, date: IsoDate): Promise<IsoDate | null> {
  const [{ lastImport }, logged] = await Promise.all([
    gymSettings.load(db),
    db.first<{ date: string | null }>(`SELECT MAX(date) AS date FROM ${GYM_WORKOUTS} WHERE source = 'app' AND date <= ?`, [date]),
  ]);
  const imported = lastImport ? importedThrough(lastImport) : null;
  const last = logged?.date ?? null;
  const here = last === null || last <= addDays(date, -LOGS_HERE_DAYS) ? null : last === date ? date : addDays(date, -1);
  return here === null || (imported !== null && imported > here) ? imported : here;
}

/** A local 'YYYY-MM-DDTHH:MM' as an ISO instant in the phone's time zone. */
export function localDateTimeToInstant(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])).toISOString();
}

const MIN_WORKOUT_MIN = 5;
const MAX_WORKOUT_MIN = 300;

/** Workouts with a plausible duration (5 min – 5 h) that started in [from, to]. */
export async function listWorkoutWindows(db: Db, from: IsoDate, to: IsoDate): Promise<WorkoutWindow[]> {
  const rows = await db.all<{ start_time: string; end_time: string | null; date: string }>(
    `SELECT start_time, end_time, date FROM ${GYM_WORKOUTS} WHERE date >= ? AND date <= ? ORDER BY start_time`,
    [from, to],
  );
  return rows.flatMap((r) => {
    const start = localDateTimeToInstant(r.start_time);
    const end = r.end_time ? localDateTimeToInstant(r.end_time) : null;
    if (!start || !end) return [];
    const minutes = (Date.parse(end) - Date.parse(start)) / 60_000;
    return minutes >= MIN_WORKOUT_MIN && minutes <= MAX_WORKOUT_MIN ? [{ start, end, date: r.date }] : [];
  });
}

/** Training performance per day in [from, to], for the recovery score. */
export async function listTrainingSignals(db: Db, from: IsoDate, to: IsoDate): Promise<TrainingSignal[]> {
  // Sessions from 4 weeks earlier are needed as each day's reference.
  const rows = await listSetRows(db, { from: addDays(from, -28) });
  return dailyPerformance(buildSessions(rows), from, to);
}

/** Each exercise's session per kind of workout and day in [from, to], with its best e1RM and volume. */
export async function listLiftSessions(db: Db, from: IsoDate, to: IsoDate): Promise<LiftSession[]> {
  const sessions = buildSessions(await listSetRows(db, { from }));
  return sessions.flatMap((s) =>
    s.date > to || s.bestE1rm === null
      ? []
      : [
          {
            date: s.date,
            series: seriesKey(s.exercise, s.variant),
            label: seriesLabel(s),
            e1rm: s.bestE1rm,
            volumeKg: s.tonnageKg,
            main: MAIN_MUSCLES.has(muscleOf(s.exercise)),
          },
        ],
  );
}

/** Working sets in [from, to] that have both weight and reps. */
export async function listLiftSets(db: Db, from: IsoDate, to: IsoDate): Promise<LiftSet[]> {
  const rows = await listSetRows(db, { from });
  return rows.flatMap((r) => {
    const estimate = e1rm(r.weightKg, r.reps);
    if (r.date > to || r.setType === 'warmup' || estimate === null || r.weightKg === null || r.reps === null) return [];
    return [
      {
        date: r.date,
        series: seriesKey(r.exercise, variantOf(r.title)),
        weightKg: r.weightKg,
        reps: r.reps,
        e1rm: estimate,
      },
    ];
  });
}

/** Today's workout from the last 4 weeks of the schedule (see planWorkout). */
export async function loadPlannedWorkout(db: Db, date: IsoDate): Promise<PlannedWorkout | null> {
  const from = addDays(date, -28);
  const [workouts, sets] = await Promise.all([
    db.all<{ start_time: string; end_time: string | null; date: string; title: string }>(
      `SELECT start_time, end_time, date, title FROM ${GYM_WORKOUTS} WHERE date >= ? AND date <= ? ORDER BY start_time`,
      [from, date],
    ),
    listSetRows(db, { from }),
  ]);
  return planWorkout(
    workouts.map((w) => ({ start: w.start_time, end: w.end_time, date: w.date, title: w.title })),
    sets.filter((s) => s.date <= date),
    date,
  );
}

export async function countWorkouts(db: Db): Promise<number> {
  return (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${GYM_WORKOUTS}`))?.n ?? 0;
}
