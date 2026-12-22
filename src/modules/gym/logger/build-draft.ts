import type { Db } from '@/core/db/types';

import { isLifting, logKindOf } from '../catalog';
import { variantOf } from '../logic/strength';
import { type DraftExercise, localMinute, newExercise, setsFromLastTime, setsFromStored, type WorkoutDraft } from '../logic/workout-draft';
import { type LastTime, loadLastTimes } from '../progression-overview';
import { loadWorkout, type StoredWorkout } from '../repo/workouts-repo';

/** The lines an exercise starts with: last time's sets moved on by the suggestion, or one empty set. */
export const setsFor = (name: string, last: LastTime | undefined) => (last ? setsFromLastTime(last.sets, last.suggestion, logKindOf(name)) : []);

/** An empty workout starting now. */
export const emptyDraft = (title: string, now: Date): WorkoutDraft => ({
  startTime: localMinute(now),
  endTime: null,
  title: title.trim(),
  note: '',
  exercises: [],
  editing: null,
  lastSetAt: null,
});

/** A workout like an earlier one: its exercises in the same order, each with what to lift now. */
export async function repeatDraft(db: Db, from: string, now: Date): Promise<WorkoutDraft | null> {
  const workout = await loadWorkout(db, from);
  if (!workout) return null;
  const draft = emptyDraft(variantOf(workout.title), now);
  const names = workout.exercises.map((e) => e.name).filter(isLifting);
  const last = await loadLastTimes(db, names, draft.title, draft.startTime);
  return {
    ...draft,
    exercises: names.reduce<DraftExercise[]>((list, name) => [...list, newExercise(list, name, setsFor(name, last.get(name)))], []),
  };
}

/** A stored workout opened to be changed. */
export const editDraft = (w: StoredWorkout): WorkoutDraft => ({
  startTime: w.startTime,
  endTime: w.endTime,
  title: w.title,
  note: w.note ?? '',
  exercises: w.exercises.reduce<DraftExercise[]>(
    (list, e) => [...list, { ...newExercise(list, e.name, setsFromStored(e.sets)), note: e.note ?? '' }],
    [],
  ),
  editing: w.startTime,
  lastSetAt: null,
});
