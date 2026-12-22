import { addDays, type IsoDate, toIsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db, SqlValue } from '@/core/db/types';

import { gymSettings } from '../settings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

import type { HevyExport, HevySet } from './parse-hevy';

export interface ImportSummary {
  workouts: number;
  newWorkouts: number;
  sets: number;
  newSets: number;
  updatedSets: number;
  /** Sets that were deleted in Hevy since the last export. */
  removedSets: number;
  firstDate: IsoDate;
  lastDate: IsoDate;
  importedAt: string;
}

/** The last day an import could have seen. */
export const lastImportedDay = (last: ImportSummary): IsoDate => toIsoDate(new Date(last.importedAt));

/**
 * The last day whose training is fully imported. An export holds everything
 * up to the moment it was made: the days before the import day are complete,
 * and the import day too when it already has a workout.
 */
export function importedThrough(last: ImportSummary): IsoDate {
  const importDay = lastImportedDay(last);
  return last.lastDate >= importDay ? last.lastDate : addDays(importDay, -1);
}

const setKey = (s: { workoutStart: string; exercise: string; setIndex: number }) =>
  `${s.workoutStart}|${s.exercise}|${s.setIndex}`;

const setValues = (s: HevySet): SqlValue[] => [
  s.setType,
  s.weightKg,
  s.reps,
  s.distanceKm,
  s.durationS,
  s.rpe,
  s.supersetId,
  s.notes,
  s.exerciseOrder,
];

interface StoredSet {
  workout_start: string;
  exercise: string;
  set_index: number;
  set_type: string;
  weight_kg: number | null;
  reps: number | null;
  distance_km: number | null;
  duration_s: number | null;
  rpe: number | null;
  superset_id: string | null;
  notes: string | null;
  exercise_order: number;
}

const storedValues = (r: StoredSet): SqlValue[] => [
  r.set_type,
  r.weight_kg,
  r.reps,
  r.distance_km,
  r.duration_s,
  r.rpe,
  r.superset_id,
  r.notes,
  r.exercise_order,
];

/**
 * Imports a full Hevy CSV export. Hevy always exports the whole history, so:
 * new workouts and sets are added, changed sets are updated, and for every
 * workout in the file its sets are made to match the file exactly.
 * Workouts missing from the file are kept, and one logged in the app at the
 * same minute wins over the file's. Running it twice changes nothing.
 */
export async function importHevy(db: Db, data: HevyExport, now: Date = new Date()): Promise<ImportSummary> {
  const importedAt = now.toISOString();
  const dates = data.workouts.map((w) => w.date).sort();

  const summary = await db.transaction(async (tx) => {
    const existing = new Map(
      (await tx.all<{ start_time: string; source: string }>(`SELECT start_time, source FROM ${GYM_WORKOUTS}`)).map((r) => [r.start_time, r.source]),
    );
    const workouts = data.workouts.filter((w) => existing.get(w.startTime) !== 'app');
    const starts = new Set(workouts.map((w) => w.startTime));
    const sets = data.sets.filter((s) => starts.has(s.workoutStart));
    const before = new Map<string, StoredSet>();
    for (const r of await tx.all<StoredSet>(`SELECT * FROM ${GYM_SETS}`)) {
      before.set(setKey({ workoutStart: r.workout_start, exercise: r.exercise, setIndex: r.set_index }), r);
    }

    let newWorkouts = 0;
    for (const w of workouts) {
      if (!existing.has(w.startTime)) newWorkouts++;
      await tx.run(
        `INSERT INTO ${GYM_WORKOUTS} (start_time, end_time, date, title, description, source, saved_at)
         VALUES (?, ?, ?, ?, ?, 'hevy', ?)
         ON CONFLICT(start_time) DO UPDATE SET
           end_time = excluded.end_time, date = excluded.date, title = excluded.title, description = excluded.description`,
        [w.startTime, w.endTime, w.date, w.title, w.description, importedAt],
      );
    }

    const inFile = new Set(sets.map(setKey));
    let removedSets = 0;
    for (const [key, r] of before) {
      if (!starts.has(r.workout_start) || inFile.has(key)) continue;
      await tx.run(`DELETE FROM ${GYM_SETS} WHERE workout_start = ? AND exercise = ? AND set_index = ?`, [
        r.workout_start,
        r.exercise,
        r.set_index,
      ]);
      removedSets++;
    }

    let newSets = 0;
    let updatedSets = 0;
    for (const s of sets) {
      const stored = before.get(setKey(s));
      if (stored && JSON.stringify(storedValues(stored)) === JSON.stringify(setValues(s))) continue;
      if (stored === undefined) newSets++;
      else updatedSets++;
      await tx.run(
        `INSERT OR REPLACE INTO ${GYM_SETS}
           (workout_start, exercise, set_index, set_type, weight_kg, reps, distance_km, duration_s, rpe, superset_id, notes, exercise_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [s.workoutStart, s.exercise, s.setIndex, ...setValues(s)],
      );
    }

    const result: ImportSummary = {
      workouts: data.workouts.length,
      sets: data.sets.length,
      newWorkouts,
      newSets,
      updatedSets,
      removedSets,
      firstDate: dates[0] ?? '',
      lastDate: dates.at(-1) ?? '',
      importedAt,
    };
    await gymSettings.save(tx, 'lastImport', result);
    return result;
  });

  notifyTablesChanged(GYM_WORKOUTS, GYM_SETS);
  return summary;
}
