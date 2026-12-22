import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadDayReadiness } from '@/core/modules/active-modules';
import type { DayReadiness } from '@/core/modules/types';

import { isEffortNote, NOTE_RULES, type NoteCause, noteCause, type TrainingNote } from './logic/notes';
import { GYM_SETS, GYM_WORKOUTS } from './tables';

export interface ReadNote {
  note: TrainingNote;
  readiness: DayReadiness | null;
  cause: NoteCause;
}

/** The latest effort notes of the training log (on an exercise or the whole workout), each with that day's sleep and resting HR. */
export async function loadTrainingNotes(db: Db, date: IsoDate): Promise<ReadNote[]> {
  const from = addDays(date, -(NOTE_RULES.days - 1));
  const [setNotes, workoutNotes] = await Promise.all([
    db.all<{ date: string; title: string; exercise: string; notes: string }>(
      `SELECT DISTINCT w.date, w.title, s.exercise, s.notes
       FROM ${GYM_SETS} s JOIN ${GYM_WORKOUTS} w ON w.start_time = s.workout_start
       WHERE w.date >= ? AND w.date <= ? AND s.notes IS NOT NULL`,
      [from, date],
    ),
    db.all<{ date: string; title: string; description: string }>(
      `SELECT date, title, description FROM ${GYM_WORKOUTS} WHERE date >= ? AND date <= ? AND description IS NOT NULL`,
      [from, date],
    ),
  ]);

  const notes: TrainingNote[] = [
    ...setNotes.map((n) => ({ date: n.date, title: n.title, exercise: n.exercise, text: n.notes })),
    ...workoutNotes.map((n) => ({ date: n.date, title: n.title, exercise: null, text: n.description })),
  ]
    .filter((n) => isEffortNote(n.text))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, NOTE_RULES.shown);

  const readiness = await loadDayReadiness(
    db,
    notes.map((n) => n.date),
  );
  return notes.map((note) => {
    const day = readiness.find((r) => r.date === note.date) ?? null;
    return { note, readiness: day, cause: noteCause(day) };
  });
}
