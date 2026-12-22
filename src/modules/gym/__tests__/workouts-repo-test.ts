import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { muscleOf } from '../catalog';
import { emptyDraft, repeatDraft } from '../logger/build-draft';
import type { SetToStore } from '../logic/workout-draft';
import { gymMigrations } from '../migrations';
import { listSetRows, loadAddedExercises } from '../repo/gym-repo';
import {
  addExercise,
  deleteWorkout,
  exercisesByUse,
  listWorkouts,
  loadDraft,
  loadWorkout,
  recentWorkouts,
  saveDraft,
  saveWorkout,
} from '../repo/workouts-repo';

import { logWorkout } from './fixture';

const BENCH = 'Bench Press (Barbell)';
const NOW = new Date(2026, 11, 20, 18, 30);

let db: ReturnType<typeof createTestDb>;
beforeEach(async () => {
  db = createTestDb();
  await runMigrations(db, [{ id: 'gym', migrations: gymMigrations }]);
});
afterEach(() => db.close());

const bench = (weightKg: number, setIndex = 0): SetToStore => ({
  exercise: BENCH,
  exerciseOrder: 0,
  setIndex,
  setType: 'normal',
  weightKg,
  reps: 8,
  durationS: null,
  notes: null,
});
const workout = (startTime: string, sets: SetToStore[] = [bench(80)]) => ({ startTime, endTime: null, title: 'علوي', note: null, sets });

describe('storing a workout', () => {
  test('it comes back as it was done; a taken minute moves to the next free one', async () => {
    expect(await saveWorkout(db, workout('2026-12-14T18:00'), null)).toBe('2026-12-14T18:00');
    expect(await saveWorkout(db, workout('2026-12-14T18:00', [bench(82.5)]), null)).toBe('2026-12-14T18:01');
    expect((await listWorkouts(db)).map((w) => [w.startTime, w.source, w.exercises, w.sets])).toEqual([
      ['2026-12-14T18:01', 'app', 1, 1],
      ['2026-12-14T18:00', 'app', 1, 1],
    ]);
    expect((await loadWorkout(db, '2026-12-14T18:01'))?.exercises).toEqual([
      { name: BENCH, note: null, sets: [{ setType: 'normal', weightKg: 82.5, reps: 8, durationS: null }] },
    ]);
  });

  test('changing one replaces its sets, and can move it to another day', async () => {
    await saveWorkout(db, workout('2026-12-14T18:00', [bench(80), bench(80, 1)]), null);
    await saveWorkout(db, workout('2026-12-13T18:00', [bench(85)]), '2026-12-14T18:00');
    expect((await listWorkouts(db)).map((w) => [w.startTime, w.sets])).toEqual([['2026-12-13T18:00', 1]]);
    expect((await listSetRows(db)).map((r) => [r.date, r.weightKg])).toEqual([['2026-12-13', 85]]);
  });

  test('deleting: only what was logged here', async () => {
    await saveWorkout(db, workout('2026-12-14T18:00'), null);
    await db.run(`INSERT INTO gym_workouts (start_time, date, title, source, saved_at) VALUES ('2026-12-12T18:00', '2026-12-12', 'Push', 'hevy', 'x')`);
    await deleteWorkout(db, '2026-12-14T18:00');
    await deleteWorkout(db, '2026-12-12T18:00');
    expect((await listWorkouts(db)).map((w) => w.startTime)).toEqual(['2026-12-12T18:00']);
    expect(await listSetRows(db)).toEqual([]);
  });
});

describe('what a workout can start from', () => {
  beforeEach(async () => {
    await logWorkout(db, '2026-09-01T18:00', 'قديم', { [BENCH]: [[70, 8]] });
    await logWorkout(db, '2026-12-07T18:00', 'علوي', { [BENCH]: [[80, 8], [80, 8]], Treadmill: [[null, 1]] });
    await logWorkout(db, '2026-12-10T18:00', 'سفلي', { 'Squat (Barbell)': [[100, 5]] });
    await logWorkout(db, '2026-12-14T18:00', 'علوي', { 'Seated Row (Machine)': [[60, 10]], [BENCH]: [[80, 8], [80, 8]] });
  });

  test('each kind of the last two months once, by its latest time', async () => {
    expect((await recentWorkouts(db, '2026-12-20')).map((w) => [w.title, w.startTime, w.exercises])).toEqual([
      ['علوي', '2026-12-14T18:00', 2],
      ['سفلي', '2026-12-10T18:00', 1],
    ]);
  });

  test('again like an earlier one: the same exercises in order, cardio left out, sets filled in and open', async () => {
    const draft = await repeatDraft(db, '2026-12-14T18:00', NOW);
    expect(draft).toMatchObject({ title: 'علوي', startTime: '2026-12-20T18:30', editing: null });
    expect(draft?.exercises.map((e) => [e.name, e.sets.map((s) => `${s.weight}×${s.reps}`), e.sets.some((s) => s.done)])).toEqual([
      ['Seated Row (Machine)', ['60×10'], false],
      [BENCH, ['80×8', '80×8'], false],
    ]);
    expect((await repeatDraft(db, '2026-12-07T18:00', NOW))?.exercises.map((e) => e.name)).toEqual([BENCH]);
    expect(await repeatDraft(db, '2020-01-01T00:00', NOW)).toBeNull();
  });

  test('the picker offers what was done last first', async () => {
    expect((await exercisesByUse(db)).slice(0, 2)).toEqual(['Seated Row (Machine)', BENCH]);
  });
});

describe('the open workout', () => {
  test('kept until it is saved or thrown away', async () => {
    expect(await loadDraft(db)).toBeNull();
    const draft = emptyDraft(' Legs ', NOW);
    await saveDraft(db, draft);
    await saveDraft(db, { ...draft, note: 'x' });
    expect(await loadDraft(db)).toMatchObject({ title: 'Legs', note: 'x' });
    await saveDraft(db, null);
    expect(await loadDraft(db)).toBeNull();
  });
});

describe('exercises added by hand', () => {
  test('one counts for the muscle picked for it', async () => {
    expect(muscleOf('Mystery Machine 3000')).toBe('other');
    await addExercise(db, 'Mystery Machine 3000', 'glutes');
    expect(muscleOf('Mystery Machine 3000')).toBe('glutes');
    await addExercise(db, 'Mystery Machine 3000', 'quads');
    expect(await loadAddedExercises(db)).toEqual([{ name: 'Mystery Machine 3000', muscle: 'quads' }]);
  });
});

describe('what counts as weight lifted', () => {
  test('the help of a machine never does, and cardio is no set', async () => {
    await logWorkout(db, '2026-12-14T18:00', 'علوي', { 'Pull Up (Assisted)': [[20, 8]], Running: [[null, 1]] });
    expect(await listSetRows(db)).toMatchObject([{ exercise: 'Pull Up (Assisted)', weightKg: null, assistKg: 20, reps: 8 }]);
  });
});
