import { addDays } from '@/core/dates';

import { muscleOf } from '../catalog';
import {
  buildSessions,
  e1rm,
  groupSeries,
  personalBest,
  progressCheck,
  type SetRow,
  seriesKey,
  variantOf,
} from '../logic/strength';
import { weeklyVolume } from '../logic/volume';

function set(date: string, exercise: string, weightKg: number | null, reps: number, extra: Partial<SetRow> = {}): SetRow {
  return {
    workoutStart: `${date}T18:00`,
    date,
    title: 'ثلاثاء',
    exercise,
    setIndex: 0,
    setType: 'normal',
    weightKg,
    reps,
    ...extra,
  };
}

describe('e1rm (Epley)', () => {
  test('w × (1 + reps / 30); a single is the weight', () => {
    expect(e1rm(100, 10)).toBeCloseTo(133.33);
    expect(e1rm(79, 10)).toBeCloseTo(105.33);
    expect(e1rm(120, 1)).toBe(120);
  });

  test('no estimate without weight or reps', () => {
    expect(e1rm(null, 18)).toBeNull();
    expect(e1rm(0, 10)).toBeNull();
    expect(e1rm(50, 0)).toBeNull();
  });
});

describe('variantOf', () => {
  test("a workout's own name makes a series; Hevy's default names don't", () => {
    expect(variantOf('ثلاثاء')).toBe('ثلاثاء');
    expect(variantOf(' جمعة ')).toBe('جمعة');
    expect(variantOf('Evening workout 🏋️')).toBe('');
    expect(variantOf('Afternoon workout 💪')).toBe('');
    expect(variantOf('Workout')).toBe('');
  });
});

describe('sessions', () => {
  test('same-day workouts merge; warm-ups are ignored; each kind of workout is its own series', () => {
    const rows = [
      set('2026-10-20', 'Bicep Curl (Cable)', 20, 15, { setType: 'warmup' }),
      set('2026-10-20', 'Bicep Curl (Cable)', 56, 12, { setIndex: 1 }),
      set('2026-10-20', 'Bicep Curl (Cable)', 56, 10, { workoutStart: '2026-10-20T20:00', setIndex: 0 }),
      set('2026-10-23', 'Bicep Curl (Cable)', 84, 10, { title: 'جمعة' }),
    ];
    const sessions = buildSessions(rows);

    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({ variant: 'ثلاثاء', sets: 2, setsText: ['56×12', '56×10'], top: { weightKg: 56, reps: 12 } });
    expect(sessions[0]?.bestE1rm).toBeCloseTo(78.4);
    expect(sessions[0]?.tonnageKg).toBe(56 * 12 + 56 * 10);

    const series = groupSeries(sessions);
    expect([...series.keys()]).toEqual([seriesKey('Bicep Curl (Cable)', 'ثلاثاء'), seriesKey('Bicep Curl (Cable)', 'جمعة')]);
  });

  test('a set without weight still counts but has no e1RM', () => {
    const [session] = buildSessions([set('2026-10-23', 'Face Pull', null, 18)]);
    expect(session).toMatchObject({ sets: 1, bestE1rm: null, top: null, setsText: ['×18'] });
  });
});

/** One session every 7 days from 2026-08-01 with the given e1RM-equivalent weights (×1 rep). */
function weekly(weights: number[], from = '2026-08-01') {
  return buildSessions(weights.map((w, i) => set(addDays(from, i * 7), 'Lat Pulldown (Cable)', w, 1)));
}

describe('personal best and plateau detection', () => {
  test('personalBest keeps the earliest date of the best value', () => {
    const pb = personalBest(weekly([90, 100, 95, 100]));
    expect(pb).toEqual({ e1rm: 100, date: '2026-08-08', weightKg: 100, reps: 1 });
  });

  test('progress: the last 4 weeks beat everything before', () => {
    const series = weekly([90, 92, 94, 95, 96, 97, 99, 101]); // last session 2026-09-19
    expect(progressCheck(series, '2026-09-20')).toMatchObject({ status: 'progress', sessionsInWindow: 4, daysSincePr: 1 });
  });

  test('plateau: no new best in the last 4 weeks', () => {
    const series = weekly([90, 95, 100, 99, 98, 100, 99, 97]);
    expect(progressCheck(series, '2026-09-20')).toMatchObject({ status: 'plateau', bestInWindow: 100, bestBefore: 100 });
    // Best (100) first reached on 2026-08-15.
    expect(progressCheck(series, '2026-09-20').daysSincePr).toBe(36);
  });

  test('not enough sessions to judge, or not trained lately', () => {
    expect(progressCheck(weekly([90, 95, 100]), '2026-08-20').status).toBe('notEnoughData');
    expect(progressCheck(weekly([90, 95, 100, 100]), '2026-12-01').status).toBe('inactive');
  });
});

describe('volume', () => {
  test('weekly volume counts distinct training days, sets, tonnage and muscles, with empty weeks', () => {
    const rows = [
      set('2026-10-17', 'Lat Pulldown (Cable)', 79, 10),
      set('2026-10-17', 'Leg Extension (Machine)', 79, 8, { workoutStart: '2026-10-17T19:00' }),
      set('2026-10-20', 'Seated Leg Curl (Machine)', 45, 10),
      set('2026-10-20', 'Face Pull', null, 18, { setType: 'normal' }),
      set('2026-10-21', 'Bench Press (Barbell)', 40, 10, { setType: 'warmup' }),
    ];
    const weeks = weeklyVolume(rows, 6, '2026-10-10', '2026-10-24');

    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-10-10', '2026-10-17', '2026-10-24']);
    expect(weeks[0]).toMatchObject({ trainingDays: 0, sets: 0 });
    expect(weeks[1]).toMatchObject({
      trainingDays: 2,
      sets: 4,
      tonnageKg: 790 + 632 + 450,
      setsByMuscle: { back: 1, quads: 1, hamstrings: 1, rearDelts: 1 },
    });
  });
});

describe('muscleOf', () => {
  test.each([
    ['Lat Pulldown (Cable)', 'back'],
    ['Seated Row (Machine)', 'back'],
    ['Incline Bench Press (Dumbbell)', 'chest'],
    ['Chest Fly (Machine)', 'chest'],
    ['Leg Extension (Machine)', 'quads'],
    ['Squat (Barbell)', 'quads'],
    ['Seated Leg Curl (Machine)', 'hamstrings'],
    ['Romanian Deadlift (Barbell)', 'hamstrings'],
    ['Seated Shoulder Press (Machine)', 'frontDelts'],
    ['Lateral Raise (Cable)', 'sideDelts'],
    ['Face Pull', 'rearDelts'],
    ['Rear Delt Reverse Fly (Machine)', 'rearDelts'],
    ['Triceps Rope Pushdown', 'triceps'],
    ['Overhead Triceps Extension (Cable)', 'triceps'],
    ['Hammer Curl (Dumbbell)', 'biceps'],
    ['Seated Palms Up Wrist Curl', 'forearms'],
    ['Seated Calf Raise', 'calves'],
    ['Crunch (Machine)', 'abs'],
    ['Back Extension (Machine)', 'lowerBack'],
    ['Something New', 'other'],
  ])('%s → %s', (exercise, muscle) => {
    expect(muscleOf(exercise)).toBe(muscle);
  });
});
