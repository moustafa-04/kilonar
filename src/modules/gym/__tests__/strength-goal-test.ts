import { addDays } from '@/core/dates';

import type { SetRow } from '../logic/strength';
import {
  bestWeeks,
  estimateMax,
  goalForecast as forecastTo,
  goalRoad as roadOf,
  type GoalSet,
  goalSets,
  goalTrend,
  type GoalWeek,
  strengthKeep,
} from '../logic/strength-goal';

// A Saturday week start; 2026-12-05 is a Saturday.
const SATURDAY = 6;
const DATE = '2026-12-18';
const BENCH = 'Bench Press (Barbell)';
const GOAL_KG = 100;

const goalForecast = (weeks: readonly GoalWeek[], date: string) => forecastTo(weeks, date, GOAL_KG);
const goalRoad = (input: Omit<Parameters<typeof roadOf>[0], 'exercise' | 'goalKg'>) => roadOf({ ...input, exercise: BENCH, goalKg: GOAL_KG });

const row = (date: string, weightKg: number | null, reps: number | null, over: Partial<SetRow> = {}): SetRow => ({
  workoutStart: `${date}T18:00`,
  date,
  title: 'Push',
  exercise: BENCH,
  setIndex: 0,
  setType: 'normal',
  weightKg,
  reps,
  ...over,
});
const set = (date: string, weightKg: number, reps: number): GoalSet => ({ date, weightKg, reps });
/** One single a week, so the estimate is the weight itself: `kgs` oldest first, the last in the week of 2026-12-12. */
const singles = (kgs: readonly number[]): GoalWeek[] =>
  bestWeeks(
    kgs.map((kg, i) => set(addDays('2026-12-14', -7 * (kgs.length - 1 - i)), kg, 1)),
    SATURDAY,
  );

describe('one-rep max', () => {
  test('the mean of Epley and Brzycki; a single is the weight itself', () => {
    // Epley 80 × (1 + 5/30) = 93.33; Brzycki 80 × 36 / 32 = 90.
    expect(estimateMax(80, 5)).toBeCloseTo((93.3333 + 90) / 2, 3);
    expect(estimateMax(85, 1)).toBe(85);
  });
});

describe('which sets count', () => {
  test('that exercise only; warm-ups and long sets left out', () => {
    const rows = [
      row('2026-12-14', 80, 5),
      row('2026-12-14', 60, 5, { setType: 'warmup' }),
      row('2026-12-14', 60, 11),
      row('2026-12-14', 60, 10, { setType: 'failure' }),
      row('2026-12-14', 40, 6, { exercise: 'Bench Press (Dumbbell)' }),
      row('2026-12-14', 70, 6, { exercise: 'Incline Bench Press (Barbell)' }),
      row('2026-12-14', null, 5),
      row('2026-12-14', 80, 0),
    ];
    expect(goalSets(rows, BENCH)).toEqual([set('2026-12-14', 80, 5), set('2026-12-14', 60, 10)]);
  });
});

describe('the best set of each week', () => {
  test('a heavy and a light day share a week: one point, the heaviest lifted kept apart', () => {
    const weeks = bestWeeks([set('2026-12-06', 85, 1), set('2026-12-10', 80, 5), set('2026-12-12', 70, 3)], SATURDAY);
    expect(weeks.map((w) => [w.weekStart, w.best.weightKg, w.heaviestKg])).toEqual([
      ['2026-12-05', 80, 85],
      ['2026-12-12', 70, 70],
    ]);
  });

  test('a running week with only its light day does not stand for the present yet', () => {
    const rows = [row('2026-12-01', 82, 3), row('2026-12-08', 85, 2), row('2026-12-14', 70, 3)];
    expect(goalRoad({ rows, weekStartDay: SATURDAY, date: DATE, cutStart: null }).current?.best.weightKg).toBe(85);
    // Once the week is over it counts, lower or not.
    expect(goalRoad({ rows, weekStartDay: SATURDAY, date: '2026-12-20', cutStart: null }).current?.best.weightKg).toBe(70);
    // A running week that beats the last one counts at once.
    expect(goalRoad({ rows: [...rows, row('2026-12-15', 87, 2)], weekStartDay: SATURDAY, date: DATE, cutStart: null }).current?.best.weightKg).toBe(87);
  });
});

describe('the numbers on the card', () => {
  test('what is left, the change over 8 weeks, and the heaviest really lifted', () => {
    const rows = [80, 80, 81, 82, 83, 84, 85, 86, 87, 88].map((kg, i) => row(addDays('2026-12-14', -7 * (9 - i)), kg, 1));
    const road = goalRoad({ rows: [...rows, row('2026-01-10', 90, 1)], weekStartDay: SATURDAY, date: DATE, cutStart: null });
    expect(road.current?.e1rm).toBe(88);
    expect(road.leftKg).toBe(12);
    expect(road.change).toEqual({ kg: 8, weeks: 8 });
    expect(road.heaviest).toEqual(set('2026-01-10', 90, 1));
    // The chart shows the last half year only.
    expect(road.weeks).toHaveLength(10);
  });

  test('no change is claimed from a few weeks', () => {
    const rows = [row('2026-12-01', 80, 1), row('2026-12-14', 82, 1)];
    expect(goalRoad({ rows, weekStartDay: SATURDAY, date: DATE, cutStart: null }).change).toBeNull();
  });
});

describe('when the goal may come', () => {
  test('a range, the fastest pace first, around the plain line', () => {
    const forecast = goalForecast(singles([80, 81.5, 82, 83.5, 84, 85.5, 86, 87.5]), DATE);
    expect(forecast.kind).toBe('range');
    if (forecast.kind !== 'range') return;
    expect(forecast.from < forecast.to).toBe(true);
    expect(forecast.perWeek).toBeCloseTo(1.04, 1);
    const plain = addDays('2026-12-14', Math.ceil(((100 - 87.3) / forecast.perWeek) * 7));
    expect(forecast.from <= plain && plain <= forecast.to).toBe(true);
  });

  test('the noisier the weeks, the wider the range', () => {
    const width = (kgs: number[]) => {
      const f = goalForecast(singles(kgs), DATE);
      return f.kind === 'range' ? Date.parse(f.to) - Date.parse(f.from) : Infinity;
    };
    expect(width([80, 81, 82, 83.2, 84, 85, 86, 87])).toBeLessThan(width([80, 82, 81, 84.5, 83, 86, 85, 88]));
  });

  test('under 6 weeks with the exercise: nothing, and it says how many there are', () => {
    expect(goalForecast(singles([80, 82, 84, 86, 88]), DATE)).toEqual({ kind: 'none', reason: 'fewWeeks', weeks: 5 });
    expect(goalForecast([], DATE)).toMatchObject({ kind: 'none', reason: 'fewWeeks', weeks: 0 });
    // Older weeks don't make up for it.
    const old = singles([70, 71, 72, 73, 74, 75, 76]).map((w) => ({ ...w, weekStart: addDays(w.weekStart, -140) }));
    expect(goalForecast([...old, ...singles([80, 82, 84])], DATE)).toMatchObject({ reason: 'fewWeeks', weeks: 3 });
  });

  test('flat, falling or too noisy to tell: nothing', () => {
    expect(goalForecast(singles([85, 85, 85, 85, 85, 85, 85]), DATE)).toMatchObject({ kind: 'none', reason: 'flat' });
    expect(goalForecast(singles([88, 87, 86.5, 86, 85, 84, 83]), DATE)).toMatchObject({ kind: 'none', reason: 'flat' });
    expect(goalForecast(singles([85, 80, 88, 79, 90, 81, 86]), DATE)).toMatchObject({ kind: 'none', reason: 'flat' });
  });

  test('three weeks without it: nothing', () => {
    expect(goalForecast(singles([80, 81, 82, 83, 84, 85, 86]), '2027-01-10')).toMatchObject({ kind: 'none', reason: 'stale' });
  });

  test('there already: by the estimate, or really lifted', () => {
    expect(goalForecast(singles([94, 95, 96, 97, 98, 99, 100]), DATE)).toEqual({ kind: 'reached', lifted: true });
    const strong = bestWeeks([0, 1, 2, 3, 4, 5, 6].map((i) => set(addDays('2026-12-14', -7 * (6 - i)), 88 + i, 5)), SATURDAY);
    expect(goalForecast(strong, DATE)).toEqual({ kind: 'reached', lifted: false });
  });

  test('the trend line ends on the latest week', () => {
    const trend = goalTrend(singles([80, 81, 82, 83]));
    expect(trend?.perWeek).toBeCloseTo(1);
    expect(trend?.to).toEqual({ date: '2026-12-12', kg: 83 });
    expect(goalTrend(singles([80, 81]))).toBeNull();
  });
});

describe('in a cut: what is kept', () => {
  const cutStart = '2026-12-05';
  const rows = [80, 82, 84, 86, 88, 90].map((kg, i) => row(addDays('2026-12-01', -7 * (5 - i)), kg, 1));

  test('no arrival at all; now against the last two weeks before it', () => {
    const road = goalRoad({ rows: [...rows, row('2026-12-08', 87.3, 1)], weekStartDay: SATURDAY, date: '2026-12-12', cutStart });
    expect(road.forecast).toBeNull();
    expect(road.keep).toMatchObject({ cutStart, baselineKg: 90, nowKg: 87.3 });
    expect(road.keep?.keptPct).toBeCloseTo(97);
  });

  test('waits for the exercise inside the cut, and looks back up to 6 weeks for one before it', () => {
    expect(goalRoad({ rows, weekStartDay: SATURDAY, date: '2026-12-06', cutStart }).keep).toMatchObject({ nowKg: null, keptPct: null, baselineKg: 90 });
    const weeks = bestWeeks([set('2026-11-04', 86, 1), set('2026-12-08', 85, 1)], SATURDAY);
    expect(strengthKeep(weeks, cutStart, weeks[1] ?? null, '2026-12-08')).toMatchObject({ baselineKg: 86, nowKg: 85, fromStart: false, missing: null });
    expect(strengthKeep(weeks.slice(0, 1), cutStart, weeks[0] ?? null, '2026-12-08')).toMatchObject({ nowKg: null, missing: 'current' });
  });

  test('a log that starts with the cut is compared with its own first two weeks', () => {
    const weeks = bestWeeks([set('2026-12-08', 85, 1), set('2026-12-15', 86, 1), set('2026-12-22', 84, 1)], SATURDAY);
    const keep = (upTo: number, date: string) => strengthKeep(weeks.slice(0, upTo), cutStart, weeks[upTo - 1] ?? null, date);
    expect(keep(2, '2026-12-15')).toMatchObject({ baselineKg: 86, fromStart: true, nowKg: null, keptPct: null, missing: 'firstWeeks' });
    expect(keep(3, '2026-12-22')).toMatchObject({ baselineKg: 86, fromStart: true, nowKg: 84, missing: null });
    expect(keep(3, '2026-12-22').keptPct).toBeCloseTo(97.7, 1);
    // First trained long after the cut began: nothing to compare with, and no use waiting.
    const late = bestWeeks([set('2027-01-12', 85, 1)], SATURDAY);
    expect(strengthKeep(late, cutStart, late[0] ?? null, '2027-01-12')).toMatchObject({ baselineKg: null, missing: 'baseline' });
  });
});
