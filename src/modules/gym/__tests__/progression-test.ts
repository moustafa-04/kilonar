import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { healthMigrations } from '@/modules/health/migrations';
import { loadDayReadiness } from '@/modules/health/recovery-overview';

import { volumeRadar, volumeSummary } from '../logic/landmarks';
import { isEffortNote, noteCause } from '../logic/notes';
import {
  adherence,
  compareWorkouts,
  type ExerciseSession,
  exerciseSessions,
  finishSets,
  suggestNext,
  weightStep,
  withPlans,
  type WorkSet,
} from '../logic/progression';
import type { SetRow } from '../logic/strength';
import { gymMigrations } from '../migrations';
import { loadLastTimes, loadProgression } from '../progression-overview';

import { logWorkout } from './fixture';

const w = (weightKg: number | null, reps: number | null): WorkSet => ({ weightKg, reps });

function session(date: string, sets: WorkSet[], extra: Partial<ExerciseSession> = {}): ExerciseSession {
  return {
    workoutStart: `${date}T18:00`,
    date,
    exercise: 'Bench Press (Barbell)',
    variant: 'الاثنين',
    sets,
    ...extra,
  };
}

describe('exerciseSessions', () => {
  test('working sets per workout and exercise, in set order; warm-ups never count', () => {
    const row = (exercise: string, setIndex: number, setType: string, weightKg: number, reps: number): SetRow => ({
      workoutStart: '2026-12-08T18:34',
      date: '2026-12-08',
      title: 'الاثنين',
      exercise,
      setIndex,
      setType,
      weightKg,
      reps,
    });
    const sessions = exerciseSessions([
      row('Bench Press (Barbell)', 1, 'normal', 82.5, 1),
      row('Bench Press (Barbell)', 2, 'warmup', 50, 8),
      row('Bench Press (Barbell)', 0, 'normal', 85, 2),
      row('Lateral Raise (Cable)', 0, 'normal', 21, 15),
    ]);
    expect(sessions.map((s) => [s.exercise, s.sets])).toEqual([
      ['Bench Press (Barbell)', [w(85, 2), w(82.5, 1)]],
      ['Lateral Raise (Cable)', [w(21, 15)]],
    ]);
  });
});

describe('adherence (plan vs actual)', () => {
  const plan = [w(80, 8), w(80, 8), w(80, 8)];

  test('the whole plan, set by set: 100% and every target hit', () => {
    expect(adherence(plan, [w(80, 8), w(80, 9), w(80, 8)])).toMatchObject({ completion: 1, hitAll: true, missedSets: 0 });
  });

  test('a dropped set counts as nothing', () => {
    const result = adherence(plan, [w(80, 8), w(80, 8)]);
    expect(result).toMatchObject({ hitAll: false, missedSets: 1, doneSets: 2, targetSets: 3 });
    expect(result?.completion).toBeCloseTo(2 / 3);
  });

  test('heavier with fewer reps is as strong as the plan, but not every target hit', () => {
    // 90×6 ≈ 108 e1RM against 80×8 ≈ 101: full marks, yet reps fell short.
    expect(adherence(plan, [w(90, 6), w(90, 6), w(90, 6)])).toMatchObject({ completion: 1, hitAll: false });
  });

  test('lighter or fewer reps scores its strength share', () => {
    const result = adherence([w(100, 5)], [w(100, 3)]);
    expect(result?.completion).toBeCloseTo((100 * (1 + 3 / 30)) / (100 * (1 + 5 / 30)));
    expect(result?.hitAll).toBe(false);
  });

  test('bodyweight targets are judged on reps; a plan without reps says nothing', () => {
    expect(adherence([w(null, 10)], [w(null, 8)])?.completion).toBeCloseTo(0.8);
    expect(adherence([w(20, null)], [w(20, 10)])).toBeNull();
  });
});

describe('withPlans', () => {
  test('each session has the previous one of the same exercise and kind of workout to match', () => {
    const planned = withPlans([
      session('2026-12-01', [w(80, 8)]),
      session('2026-12-04', [w(60, 12)], { variant: 'الخميس' }),
      session('2026-12-08', [w(80, 9)]),
    ]);
    expect(planned.map((p) => p.plan)).toEqual([null, null, { sets: [w(80, 8)], previousDate: '2026-12-01' }]);
  });
});

describe('weightStep', () => {
  test('the smallest gap between loads this exercise has used', () => {
    const history = [session('2026-11-01', [w(79, 10)]), session('2026-11-08', [w(86, 10), w(93, 8)])];
    expect(weightStep(history, 'Seated Row (Machine)')).toBe(7);
  });

  test('without two loads yet, a guess from the equipment', () => {
    const one = [session('2026-11-01', [w(60, 8)])];
    expect(weightStep(one, 'Bench Press (Barbell)')).toBe(2.5);
    expect(weightStep(one, 'Incline Bench Press (Dumbbell)')).toBe(2);
    expect(weightStep(one, 'Lat Pulldown (Cable)')).toBe(5);
  });
});

describe('suggestNext (double progression)', () => {
  const series = (...sessions: ExerciseSession[]) => withPlans(sessions);

  test('every target hit two sessions running: one weight step up, same reps', () => {
    const s = suggestNext(
      series(
        session('2026-11-17', [w(80, 8), w(80, 8)]),
        session('2026-11-24', [w(80, 8), w(80, 8)]),
        session('2026-12-01', [w(80, 8), w(80, 9)]),
      ),
    );
    expect(s?.streak).toBe(2);
    expect(s?.step).toEqual({ kind: 'weight', weightKg: 82.5, reps: 8, stepKg: 2.5 });
  });

  test('a step over 15% of the load (light cable work): one more rep instead', () => {
    const s = suggestNext(
      series(
        session('2026-11-17', [w(14, 15)], { exercise: 'Lateral Raise (Cable)' }),
        session('2026-11-24', [w(14, 15)], { exercise: 'Lateral Raise (Cable)' }),
        session('2026-12-01', [w(14, 15)], { exercise: 'Lateral Raise (Cable)' }),
      ),
    );
    expect(s?.step).toEqual({ kind: 'reps', weightKg: 14, reps: 16 });
  });

  test('hit once: do it again before going up', () => {
    const s = suggestNext(series(session('2026-11-24', [w(80, 8)]), session('2026-12-01', [w(80, 8)])));
    expect(s?.step).toEqual({ kind: 'repeat', sets: [w(80, 8)], reason: 'confirm' });
  });

  test('a missed plan: finish it, keeping what was lifted heavier', () => {
    const s = suggestNext(
      series(session('2026-11-24', [w(36, 10), w(36, 10), w(36, 8)]), session('2026-12-01', [w(42, 12), w(42, 12)])),
    );
    expect(s?.step).toEqual({ kind: 'repeat', sets: [w(42, 12), w(42, 12), w(36, 8)], reason: 'finish' });
  });

  test('heavier than the plan with fewer reps: hold that load, never back to the lighter plan', () => {
    const s = suggestNext(series(session('2026-11-24', [w(45, 10), w(45, 8)]), session('2026-12-01', [w(60, 8), w(60, 6)])));
    expect(s?.step).toEqual({ kind: 'repeat', sets: [w(60, 8), w(60, 6)], reason: 'heavier' });
  });

  test('the first session of a series has nothing to judge against', () => {
    expect(suggestNext(series(session('2026-12-01', [w(60, 8)])))?.step).toMatchObject({ kind: 'repeat', reason: 'first' });
    expect(suggestNext([])).toBeNull();
  });

  test('finishSets keeps extra sets done beyond the plan', () => {
    expect(finishSets([w(80, 8)], [w(80, 8), w(70, 10)])).toEqual([w(80, 8), w(70, 10)]);
  });
});

describe('compareWorkouts (same kind, previous time)', () => {
  test('best e1RM and volume change per exercise; a new exercise has nothing to compare', () => {
    const [bench, newOne] = compareWorkouts(
      [session('2026-12-15', [w(80, 10)]), session('2026-12-15', [w(20, 12)], { exercise: 'Cable Fly' })],
      [session('2026-12-08', [w(80, 8)])],
    );
    expect(bench?.e1rmPct).toBeCloseTo(((80 * (1 + 10 / 30)) / (80 * (1 + 8 / 30)) - 1) * 100);
    expect(bench?.volumePct).toBeCloseTo(25);
    expect(newOne).toMatchObject({ before: null, e1rmPct: null, volumePct: null });
  });
});

describe('loadProgression', () => {
  const BENCH = 'Bench Press (Barbell)';
  /** Two weeks and a Monday of upper on Mondays, lower on Thursdays; the last Monday (2026-12-14) dropped a set of the bench. */
  async function seeded() {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'gym', migrations: gymMigrations }]);
    await logWorkout(db, '2026-11-30T18:00', 'علوي', { [BENCH]: [[80, 8], [80, 8]], 'Seated Row (Machine)': [[60, 10]] });
    await logWorkout(db, '2026-12-03T18:00', 'سفلي', { 'Squat (Barbell)': [[100, 5]] });
    await logWorkout(db, '2026-12-07T18:00', 'علوي', { [BENCH]: [[80, 8], [80, 8]], 'Seated Row (Machine)': [[60, 10]] });
    await logWorkout(db, '2026-12-10T18:00', 'سفلي', { 'Squat (Barbell)': [[100, 5]] });
    await logWorkout(db, '2026-12-14T18:00', 'علوي', { [BENCH]: [[80, 8]], 'Seated Row (Machine)': [[60, 10]] });
    return db;
  }

  test('the last week, newest first, each exercise against its previous time', async () => {
    const db = await seeded();
    const { recent } = await loadProgression(db, '2026-12-15');
    expect(recent.map((r) => [r.date, r.previousDate])).toEqual([
      ['2026-12-14', '2026-12-07'],
      ['2026-12-10', '2026-12-03'],
    ]);
    const [bench, row] = recent[0]?.exercises ?? [];
    expect(bench).toMatchObject({ plan: { previousDate: '2026-12-07' }, adherence: { completion: 0.5, missedSets: 1 }, short: true });
    expect(bench?.change?.volumePct).toBeCloseTo(-50);
    expect(row).toMatchObject({ adherence: { hitAll: true }, short: false });
    expect(recent[0]?.completion).toBeCloseTo(0.75);
    db.close();
  });

  test('the next workout: the day, where it starts from, and a step for each exercise', async () => {
    const db = await seeded();
    const { next } = await loadProgression(db, '2026-12-15');
    expect(next).toMatchObject({ date: '2026-12-17', title: 'سفلي', from: '2026-12-10T18:00' });
    expect(next?.suggestions.map((s) => [s.exercise, s.step.kind])).toEqual([['Squat (Barbell)', 'repeat']]);
    db.close();
  });

  test('last time for the logger: the same kind of workout first, else the latest with it; never done is absent', async () => {
    const db = await seeded();
    const upper = await loadLastTimes(db, [BENCH, 'Seated Row (Machine)', 'Face Pull'], 'علوي', '2026-12-21T18:00');
    expect([...upper.keys()].sort()).toEqual([BENCH, 'Seated Row (Machine)']);
    expect(upper.get(BENCH)).toMatchObject({ date: '2026-12-14', suggestion: { step: { kind: 'repeat', reason: 'finish', sets: [w(80, 8), w(80, 8)] } } });
    // The row was done in full twice running: one step up.
    expect(upper.get('Seated Row (Machine)')?.suggestion?.step).toMatchObject({ kind: 'weight', weightKg: 65, reps: 10 });

    // In a kind of workout that never had it, and before a given workout.
    const other = await loadLastTimes(db, [BENCH], 'صدر', '2026-12-14T18:00');
    expect(other.get(BENCH)).toMatchObject({ date: '2026-12-07', sets: [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 8 }] });
    db.close();
  });

  test('nothing logged: nothing to review and nothing next', async () => {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'gym', migrations: gymMigrations }]);
    expect(await loadProgression(db, '2026-12-15')).toEqual({ recent: [], next: null });
    db.close();
  });
});

describe('weekly gaps', () => {
  test('a core muscle without one direct set is flagged, even if another exercise helps it', () => {
    const rows: SetRow[] = Array.from({ length: 4 }, (_, i) => ({
      workoutStart: '2026-12-10T18:00',
      date: '2026-12-10',
      title: 'الخميس',
      exercise: 'Squat (Barbell)',
      setIndex: i,
      setType: 'normal',
      weightKg: 100,
      reps: 5,
    }));
    const { untrained } = volumeSummary(volumeRadar(rows, '2026-11-14', '2026-12-11'));
    expect(untrained).toContain('hamstrings');
    expect(untrained).not.toContain('quads');
  });
});

describe('notes next to readiness', () => {
  test('effort notes are picked, set-ups are not', () => {
    expect(isEffortNote('Hard')).toBe(true);
    expect(isEffortNote('صعب')).toBe(true);
    expect(isEffortNote('إصابة بالكتف')).toBe(true);
    expect(isEffortNote('المقعد على 4')).toBe(false);
  });

  test('short sleep or a raised resting HR points at recovery; both normal at the training', () => {
    const day = { date: '2026-12-15', sleepMin: 400, restingHr: 56 };
    expect(noteCause({ ...day, sleepDeltaMin: -60, rhrDelta: 0 })).toBe('recovery');
    expect(noteCause({ ...day, sleepDeltaMin: 0, rhrDelta: 4 })).toBe('recovery');
    expect(noteCause({ ...day, sleepDeltaMin: -20, rhrDelta: 1 })).toBe('training');
    expect(noteCause(null)).toBe('unknown');
  });

  test("health reads a day's sleep and resting HR against the 30 days before", async () => {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    for (let i = 1; i <= 30; i++) {
      await db.run(`INSERT INTO activity_day (date, sleep_min, resting_hr, synced_at) VALUES (?, 450, 55, 'x')`, [addDays('2026-12-15', -i)]);
    }
    await db.run(`INSERT INTO activity_day (date, sleep_min, resting_hr, synced_at) VALUES ('2026-12-15', 380, 60, 'x')`);
    const [day] = await loadDayReadiness(db, ['2026-12-15', '2026-12-20']);
    expect(day).toEqual({ date: '2026-12-15', sleepMin: 380, sleepDeltaMin: -70, restingHr: 60, rhrDelta: 5 });
    expect(noteCause(day ?? null)).toBe('recovery');
    db.close();
  });
});
