import { addDays, type IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { learnExercise } from '../catalog';
import { variantOf } from '../logic/strength';
import { minuteAfter, type SetToStore, type StoredSet, type WorkoutDraft } from '../logic/workout-draft';
import type { Muscle } from '../muscles';
import { GYM_DRAFT, GYM_EXERCISES, GYM_SETS, GYM_WORKOUTS } from '../tables';

export interface WorkoutSummary {
  startTime: string;
  date: IsoDate;
  title: string;
  source: 'app' | 'hevy';
  exercises: number;
  sets: number;
}

/** Every workout, newest first. */
export async function listWorkouts(db: Db): Promise<WorkoutSummary[]> {
  const rows = await db.all<{ start_time: string; date: string; title: string; source: 'app' | 'hevy'; exercises: number; sets: number }>(
    `SELECT w.start_time, w.date, w.title, w.source, COUNT(DISTINCT s.exercise) AS exercises, COUNT(s.exercise) AS sets
     FROM ${GYM_WORKOUTS} w LEFT JOIN ${GYM_SETS} s ON s.workout_start = w.start_time
     GROUP BY w.start_time ORDER BY w.start_time DESC`,
  );
  return rows.map((r) => ({ startTime: r.start_time, date: r.date, title: r.title, source: r.source, exercises: r.exercises, sets: r.sets }));
}

export interface StoredExercise {
  name: string;
  note: string | null;
  sets: StoredSet[];
}

export interface StoredWorkout {
  startTime: string;
  endTime: string | null;
  date: IsoDate;
  title: string;
  note: string | null;
  exercises: StoredExercise[];
}

/** One workout with everything in it, as stored, in the order it was done. */
export async function loadWorkout(db: Db, startTime: string): Promise<StoredWorkout | null> {
  const [workout, sets] = await Promise.all([
    db.first<{ end_time: string | null; date: string; title: string; description: string | null }>(
      `SELECT end_time, date, title, description FROM ${GYM_WORKOUTS} WHERE start_time = ?`,
      [startTime],
    ),
    db.all<{ exercise: string; set_type: string; weight_kg: number | null; reps: number | null; duration_s: number | null; notes: string | null }>(
      `SELECT exercise, set_type, weight_kg, reps, duration_s, notes FROM ${GYM_SETS}
       WHERE workout_start = ? ORDER BY exercise_order, exercise, set_index`,
      [startTime],
    ),
  ]);
  if (!workout) return null;
  const exercises = new Map<string, StoredExercise>();
  for (const s of sets) {
    const exercise = exercises.get(s.exercise) ?? { name: s.exercise, note: null, sets: [] };
    exercise.note ??= s.notes;
    exercise.sets.push({ setType: s.set_type, weightKg: s.weight_kg, reps: s.reps, durationS: s.duration_s });
    exercises.set(s.exercise, exercise);
  }
  return {
    startTime,
    endTime: workout.end_time,
    date: workout.date,
    title: workout.title,
    note: workout.description,
    exercises: [...exercises.values()],
  };
}

export interface RecentWorkout {
  title: string;
  /** Its latest time. */
  startTime: string;
  date: IsoDate;
  exercises: number;
}

/** Workouts older than this aren't offered again. */
const RECENT_DAYS = 60;

/** The kinds of workout done lately, each with its latest time, the most recent first. */
export async function recentWorkouts(db: Db, date: IsoDate): Promise<RecentWorkout[]> {
  const byTitle = new Map<string, RecentWorkout>();
  for (const w of await listWorkouts(db)) {
    if (w.date < addDays(date, -RECENT_DAYS) || w.sets === 0) continue;
    const title = variantOf(w.title);
    if (!byTitle.has(title)) byTitle.set(title, { title, startTime: w.startTime, date: w.date, exercises: w.exercises });
  }
  return [...byTitle.values()];
}

/** Every exercise done, the latest first and in that workout's order: what the picker offers before anything is typed. */
export async function exercisesByUse(db: Db): Promise<string[]> {
  // With MAX() alone, SQLite reads the other columns from the row that has the maximum.
  const rows = await db.all<{ exercise: string }>(
    `SELECT exercise, exercise_order, MAX(workout_start) AS last FROM ${GYM_SETS} GROUP BY exercise ORDER BY last DESC, exercise_order`,
  );
  return rows.map((r) => r.exercise);
}

/**
 * Stores a workout logged in the app and returns its start time. A new one
 * whose minute is taken moves to the next free minute; an edited one keeps
 * its place and replaces what was there.
 */
export async function saveWorkout(
  db: Db,
  workout: { startTime: string; endTime: string | null; title: string; note: string | null; sets: readonly SetToStore[] },
  editing: string | null,
  now: Date = new Date(),
): Promise<string> {
  const start = await db.transaction(async (tx) => {
    let startTime = workout.startTime;
    while (startTime !== editing && (await tx.first(`SELECT 1 FROM ${GYM_WORKOUTS} WHERE start_time = ?`, [startTime]))) startTime = minuteAfter(startTime);
    if (editing !== null) await removeWorkout(tx, editing);
    await tx.run(
      `INSERT INTO ${GYM_WORKOUTS} (start_time, end_time, date, title, description, source, saved_at) VALUES (?, ?, ?, ?, ?, 'app', ?)`,
      [startTime, workout.endTime, startTime.slice(0, 10), workout.title.trim(), workout.note, now.toISOString()],
    );
    for (const s of workout.sets) {
      await tx.run(
        `INSERT INTO ${GYM_SETS} (workout_start, exercise, set_index, set_type, weight_kg, reps, duration_s, notes, exercise_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [startTime, s.exercise, s.setIndex, s.setType, s.weightKg, s.reps, s.durationS, s.notes, s.exerciseOrder],
      );
    }
    return startTime;
  });
  notifyTablesChanged(GYM_WORKOUTS, GYM_SETS);
  return start;
}

async function removeWorkout(tx: Db, startTime: string): Promise<void> {
  await tx.run(`DELETE FROM ${GYM_SETS} WHERE workout_start IN (SELECT start_time FROM ${GYM_WORKOUTS} WHERE start_time = ? AND source = 'app')`, [startTime]);
  await tx.run(`DELETE FROM ${GYM_WORKOUTS} WHERE start_time = ? AND source = 'app'`, [startTime]);
}

/** Deletes a workout logged in the app. One from Hevy stays: the next import would bring it back. */
export async function deleteWorkout(db: Db, startTime: string): Promise<void> {
  await db.transaction((tx) => removeWorkout(tx, startTime));
  notifyTablesChanged(GYM_WORKOUTS, GYM_SETS);
}

/** Adds an exercise the catalog doesn't have, under the muscle it targets. */
export async function addExercise(db: Db, name: string, muscle: Muscle, now: Date = new Date()): Promise<void> {
  await db.run(
    `INSERT INTO ${GYM_EXERCISES} (name, muscle, created_at) VALUES (?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET muscle = excluded.muscle`,
    [name, muscle, now.toISOString()],
  );
  learnExercise(name, muscle);
  notifyTablesChanged(GYM_EXERCISES);
}

/** The workout being logged right now, or null. */
export async function loadDraft(db: Db): Promise<WorkoutDraft | null> {
  const row = await db.first<{ draft: string }>(`SELECT draft FROM ${GYM_DRAFT} WHERE id = 1`);
  return row ? (JSON.parse(row.draft) as WorkoutDraft) : null;
}

/** Keeps the workout being logged, so nothing is lost if the app closes; null when it's saved or thrown away. */
export async function saveDraft(db: Db, draft: WorkoutDraft | null): Promise<void> {
  if (draft === null) await db.run(`DELETE FROM ${GYM_DRAFT}`);
  else await db.run(`INSERT INTO ${GYM_DRAFT} (id, draft) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET draft = excluded.draft`, [JSON.stringify(draft)]);
  notifyTablesChanged(GYM_DRAFT);
}
