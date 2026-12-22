import { comparePeriods, median } from '../logic/compare';
import { bodyWeightOn, comparableKg, levelThresholds, standardFor, strengthLevel, strengthLevelUrl } from '../logic/standards';
import { buildSessions, type SetRow } from '../logic/strength';

const bench = standardFor('Bench Press (Barbell)');

describe('strength standards', () => {
  test('known names and patterns resolve; unknown ones have no standard', () => {
    expect(bench).not.toBeNull();
    expect(standardFor('Lat Pulldown (Cable)')?.approximate).toBe(true);
    expect(standardFor('Hammer Curl (Dumbbell)')?.perHand).toBe(true);
    expect(standardFor('Front Squat (Barbell)')).not.toBeNull();
    expect(standardFor('Underwater Basket Weaving')).toBeNull();
  });

  test('at the reference weight the thresholds are the ratios × 80 kg', () => {
    if (!bench) throw new Error('no bench standard');
    expect(levelThresholds(bench, 80).map((kg) => Math.round(kg))).toEqual([56, 68, 80, 100, 128]);
  });

  test('heavier lifters need more kg but a lower ratio', () => {
    if (!bench) throw new Error('no bench standard');
    const light = levelThresholds(bench, 70)[2] ?? 0;
    const heavy = levelThresholds(bench, 100)[2] ?? 0;
    expect(heavy).toBeGreaterThan(light);
    expect(heavy / 100).toBeLessThan(light / 70);
  });

  test('levels, score and the next step', () => {
    if (!bench) throw new Error('no bench standard');
    const mid = strengthLevel(bench, 90, 80); // between intermediate (80) and advanced (100)
    expect(mid.level).toBe('intermediate');
    expect(mid.score).toBeCloseTo(2.5, 5);
    expect(mid.next?.level).toBe('advanced');
    expect(mid.next?.kg).toBeCloseTo(100, 5);

    const weak = strengthLevel(bench, 40, 80);
    expect(weak.level).toBeNull();
    expect(weak.score).toBeLessThan(0);

    const top = strengthLevel(bench, 150, 80);
    expect(top.level).toBe('elite');
    expect(top.next).toBeNull();
  });

  test('two dumbbells compare per hand, whichever way they are written down', () => {
    const incline = standardFor('Incline Bench Press (Dumbbell)');
    const row = standardFor('Dumbbell Row');
    if (!incline || !row) throw new Error('missing standard');
    expect(comparableKg(incline, 70, 'both')).toBe(35);
    expect(comparableKg(incline, 35, 'each')).toBe(35);
    // One dumbbell at a time, or no dumbbells: the logged weight is the weight.
    expect(comparableKg(row, 30, 'both')).toBe(30);
    expect(comparableKg(standardFor('Lat Pulldown (Cable)') ?? incline, 80, 'both')).toBe(80);
  });

  test('Strength Level links exist for the main lifts', () => {
    expect(strengthLevelUrl('Bench Press (Barbell)')).toBe('https://strengthlevel.com/strength-standards/bench-press/kg');
    expect(strengthLevelUrl('Face Pull')).toBeNull();
  });

  test('women use lower thresholds', () => {
    if (!bench) throw new Error('no bench standard');
    expect(levelThresholds(bench, 60, 'female')[0] ?? 0).toBeLessThan(levelThresholds(bench, 60, 'male')[0] ?? 0);
  });

  test('body weight on a date is the latest point on or before it', () => {
    const weights = [
      { date: '2026-01-01', kg: 70 },
      { date: '2026-02-01', kg: 72 },
    ];
    expect(bodyWeightOn(weights, '2026-01-15')).toBe(70);
    expect(bodyWeightOn(weights, '2026-03-01')).toBe(72);
    expect(bodyWeightOn(weights, '2025-12-01')).toBe(70);
    expect(bodyWeightOn([], '2026-01-01')).toBeNull();
  });
});

const set = (date: string, exercise: string, weightKg: number, reps: number, title = 'يوم'): SetRow => ({
  workoutStart: `${date}T18:00:00.000Z`,
  date,
  title,
  exercise,
  setIndex: 0,
  setType: 'normal',
  weightKg,
  reps,
});

describe('period comparison', () => {
  test('median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  test('compares best e1RM and volume against the previous window', () => {
    const rows = [
      // previous month (2026-08-27 … 2026-09-25)
      set('2026-09-01', 'Lat Pulldown (Cable)', 70, 10),
      set('2026-09-01', 'Chest Press (Machine)', 60, 10),
      set('2026-09-05', 'Leg Press (Machine)', 150, 10),
      // this month (2026-09-26 … 2026-10-25)
      set('2026-10-10', 'Lat Pulldown (Cable)', 77, 10),
      set('2026-10-10', 'Chest Press (Machine)', 57, 10),
      set('2026-10-12', 'Lat Pulldown (Cable)', 70, 8),
    ];
    const weights = [
      { date: '2026-09-25', kg: 70 },
      { date: '2026-10-25', kg: 77 },
    ];
    const c = comparePeriods(rows, buildSessions(rows), 'month', '2026-10-25', weights);

    expect(c.from).toBe('2026-09-26');
    expect(c.previousTo).toBe('2026-09-25');
    expect(c.previousFrom).toBe('2026-08-27');
    expect(c.current).toMatchObject({ trainingDays: 2, sets: 3 });
    expect(c.previous).toMatchObject({ trainingDays: 2, sets: 3 });

    // Leg press was only trained before, so only two series compare.
    expect(c.series.map((s) => s.exercise)).toEqual(['Lat Pulldown (Cable)', 'Chest Press (Machine)']);
    expect(c.series[0]?.change).toBeCloseTo(0.1, 5);
    expect(c.series[1]?.change).toBeCloseTo(-0.05, 5);
    expect(c.strengthChange).toBeCloseTo(0.025, 5);
    // A 10% heavier body: weaker per kilogram.
    expect(c.bodyWeight).toEqual({ current: 77, previous: 70 });
    expect(c.relativeChange).toBeLessThan(0);
  });

  test('no shared series means no strength change', () => {
    const rows = [set('2026-10-20', 'Lat Pulldown (Cable)', 70, 10)];
    const c = comparePeriods(rows, buildSessions(rows), 'week', '2026-10-25');
    expect(c.strengthChange).toBeNull();
    expect(c.relativeChange).toBeNull();
    expect(c.current.sets).toBe(1);
    expect(c.previous.sets).toBe(0);
  });
});
