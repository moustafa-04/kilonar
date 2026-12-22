import { addDays } from '@/core/dates';

import { focusOf, planWorkout, type WorkoutRecord } from '../logic/next-workout';
import type { SetRow } from '../logic/strength';

const sets = (start: string, exercise: string, count: number, setType = 'normal'): SetRow[] =>
  Array.from({ length: count }, (_, i) => ({
    workoutStart: start,
    date: start.slice(0, 10),
    title: '',
    exercise,
    setIndex: i,
    setType,
    weightKg: 50,
    reps: 10,
  }));

/** The split: push on Monday and Thursday, pull on Tuesday and Friday, each with one leg exercise. */
const PUSH = ['Incline Bench Press (Dumbbell)', 'Chest Press (Machine)', 'Seated Shoulder Press (Machine)', 'Triceps Rope Pushdown', 'Leg Extension (Machine)'];
const PULL = ['Lat Pulldown (Cable)', 'Seated Row (Machine)', 'Hammer Curl (Dumbbell)', 'Face Pull', 'Seated Leg Curl (Machine)'];
const DAYS: [string, string, string[]][] = [];
for (let week = 0; week < 4; week++) {
  const monday = addDays('2026-10-26', week * 7);
  DAYS.push([monday, 'الاثنين', PUSH], [addDays(monday, 1), 'ثلاثاء', PULL], [addDays(monday, 3), 'الخميس', PUSH], [addDays(monday, 4), 'جمعة', PULL]);
}
const WORKOUTS: WorkoutRecord[] = DAYS.map(([date, title], i) => ({
  start: `${date}T${i % 2 ? '19:00' : '19:20'}`,
  end: `${date}T${i % 2 ? '20:15' : '20:30'}`,
  date,
  title,
}));
const SETS: SetRow[] = DAYS.flatMap(([, , exercises], i) => {
  const start = WORKOUTS[i]?.start ?? '';
  return exercises.flatMap((exercise) => sets(start, exercise, 4)).concat(sets(start, 'Crunch (Machine)', 2));
});

describe('what a day trains', () => {
  test('push, pull or legs by the share of sets; a leg exercise on an upper day does not change it', () => {
    expect(focusOf(PUSH.flatMap((e) => sets('x', e, 4)))).toBe('push');
    expect(focusOf(PULL.flatMap((e) => sets('x', e, 4)))).toBe('pull');
    expect(focusOf([...sets('x', 'Squat (Barbell)', 6), ...sets('x', 'Seated Leg Curl (Machine)', 4), ...sets('x', 'Bench Press (Barbell)', 4)])).toBe('legs');
    expect(focusOf([...sets('x', 'Bench Press (Barbell)', 6), ...sets('x', 'Lat Pulldown (Cable)', 6)])).toBe('upper');
    expect(focusOf([...sets('x', 'Bench Press (Barbell)', 4), ...sets('x', 'Lat Pulldown (Cable)', 4), ...sets('x', 'Squat (Barbell)', 4)])).toBe('full');
    expect(focusOf(sets('x', 'Crunch (Machine)', 4))).toBeNull();
    expect(focusOf(sets('x', 'Bench Press (Barbell)', 4, 'warmup'))).toBeNull();
  });
});

describe("today's workout from the schedule", () => {
  test('a Monday: the push routine done on Mondays, at its usual time', () => {
    expect(planWorkout(WORKOUTS, SETS, '2026-11-23')).toEqual({
      trainingDay: true,
      focus: 'push',
      title: 'الاثنين',
      startMin: 19 * 60 + 20,
      minutes: 70,
      done: false,
    });
    expect(planWorkout(WORKOUTS, SETS, '2026-11-24')).toMatchObject({ focus: 'pull', title: 'ثلاثاء', startMin: 19 * 60, minutes: 75 });
  });

  test('a rest day: not a training day, and the focus that would follow the last workout', () => {
    // Saturday, after Friday's pull.
    expect(planWorkout(WORKOUTS, SETS, '2026-11-21')).toMatchObject({ trainingDay: false, focus: 'push', title: null });
  });

  test("today's workout already in: it decides", () => {
    const today: WorkoutRecord = { start: '2026-11-21T11:00', end: '2026-11-21T12:30', date: '2026-11-21', title: 'Morning workout' };
    const legs = [...sets(today.start, 'Squat (Barbell)', 6), ...sets(today.start, 'Leg Press (Machine)', 4)];
    expect(planWorkout([...WORKOUTS, today], [...SETS, ...legs], '2026-11-21')).toEqual({
      trainingDay: true,
      focus: 'legs',
      title: null,
      startMin: 11 * 60,
      minutes: 90,
      done: true,
    });
  });

  test('nothing in the last 4 weeks: no plan', () => {
    expect(planWorkout(WORKOUTS, SETS, '2027-03-01')).toBeNull();
  });
});
