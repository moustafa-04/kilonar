import { addDays } from '@/core/dates';

import { EXERCISES } from '../exercises';
import { decayedLoad, jointRadar, loadedSets, loadZone } from '../logic/joint-load';
import { jointLoadOf } from '../logic/joint-matrix';
import type { SetRow } from '../logic/strength';

const set = (date: string, exercise: string, weightKg: number | null, reps: number | null, hour = 19, setType = 'normal'): SetRow => ({
  workoutStart: `${date}T${String(hour).padStart(2, '0')}:00`,
  date,
  title: '',
  exercise,
  setIndex: 0,
  setType,
  weightKg,
  reps,
});
const sets = (date: string, exercise: string, count: number, weightKg = 80, reps = 10) =>
  Array.from({ length: count }, () => set(date, exercise, weightKg, reps));

describe('the load each exercise puts on the joints', () => {
  test('the examples: deadlifts and RDLs load the lower back fully, rows by how supported the chest is', () => {
    expect(jointLoadOf('Deadlift (Barbell)').lumbar).toBe(1);
    expect(jointLoadOf('Romanian Deadlift (Dumbbell)').lumbar).toBe(1);
    expect(jointLoadOf('Squat (Barbell)')).toMatchObject({ lumbar: 0.85, knee: 0.9 });
    expect(jointLoadOf('Seated Row (Machine)')).toMatchObject({ lumbar: 0.15, elbow: 0.4 });
    expect(jointLoadOf('Seated Cable Row').lumbar).toBe(0.45);
    expect(jointLoadOf('Bent Over Row (Barbell)').lumbar).toBe(0.75);
    expect(jointLoadOf('Lat Pulldown (Cable)')).toMatchObject({ lumbar: 0.25, elbow: 0.35 });
    expect(jointLoadOf('Chest Press (Machine)')).toMatchObject({ lumbar: 0.05, shoulder: 0.5 });
  });

  test.each([
    ['Bench Press (Smith Machine)', 'shoulder', 0.7],
    ['Seated Shoulder Press (Machine)', 'shoulder', 0.8],
    ['Overhead Press (Barbell)', 'lumbar', 0.5],
    ['Overhead Triceps Extension (Cable)', 'elbow', 0.8],
    ['Triceps Rope Pushdown', 'elbow', 0.6],
    ['Preacher Curl (Barbell)', 'elbow', 0.8],
    ['Bicep Curl (Barbell)', 'lumbar', 0.15],
    ['Seated Palms Up Wrist Curl', 'elbow', 0.2],
    ['Seated Leg Curl (Machine)', 'knee', 0.35],
    ['Leg Extension (Machine)', 'knee', 0.6],
    ['Back Extension (Machine)', 'lumbar', 0.7],
    ['Crunch (Machine)', 'lumbar', 0.25],
    ['Face Pull', 'shoulder', 0.3],
  ] as const)('%s: %s %s', (exercise, joint, value) => {
    expect(jointLoadOf(exercise)[joint]).toBe(value);
  });

  test('every exercise of the catalog loads something; an unknown name loads nothing', () => {
    for (const { name } of EXERCISES) {
      const total = Object.values(jointLoadOf(name)).reduce((s, v) => s + v, 0);
      expect([name, total > 0]).toEqual([name, true]);
    }
    expect(jointLoadOf('Sled Push')).toEqual({ lumbar: 0, shoulder: 0, elbow: 0, knee: 0 });
  });
});

describe('the load of each set', () => {
  test('intensity: the set against the best of the last 8 weeks; warm-ups left out; no weight counts at 75%', () => {
    const loaded = loadedSets([
      set('2026-11-02', 'Lat Pulldown (Cable)', 80, 10),
      set('2026-11-09', 'Lat Pulldown (Cable)', 60, 10),
      set('2026-11-09', 'Lat Pulldown (Cable)', 40, 10, 19, 'warmup'),
      set('2026-11-09', 'Pull Up', null, 8),
    ]);
    expect(loaded).toHaveLength(3);
    expect(loaded[0]?.load.lumbar).toBeCloseTo(0.25);
    expect(loaded[1]?.load.lumbar).toBeCloseTo(0.25 * 0.75);
    expect(loaded[2]?.load.shoulder).toBeCloseTo(0.5 * 0.75);
  });

  test('it halves every 48 hours on the lower back, every 36 on the joints, and is gone after 7 days', () => {
    const loaded = loadedSets([set('2026-11-09', 'Deadlift (Barbell)', 140, 5)]);
    const at = (hours: number) => new Date(2026, 10, 9, 19 + hours).getTime();
    expect(decayedLoad(loaded, 'lumbar', at(0))).toBeCloseTo(1);
    expect(decayedLoad(loaded, 'lumbar', at(48))).toBeCloseTo(0.5);
    expect(decayedLoad(loaded, 'knee', at(36))).toBeCloseTo(0.175);
    expect(decayedLoad(loaded, 'lumbar', at(24 * 7 + 1))).toBe(0);
    expect(decayedLoad(loaded, 'lumbar', at(-1))).toBe(0);
  });
});

/** Six weeks of the usual split: push Monday and Thursday, pull Tuesday and Friday. */
function usualWeeks(until: string): SetRow[] {
  const rows: SetRow[] = [];
  for (let monday = '2026-10-05'; monday <= until; monday = addDays(monday, 7)) {
    const push = (d: string) => [...sets(d, 'Chest Press (Machine)', 4, 70), ...sets(d, 'Seated Shoulder Press (Machine)', 4, 60), ...sets(d, 'Triceps Rope Pushdown', 4, 50)];
    const pull = (d: string) => [...sets(d, 'Lat Pulldown (Cable)', 4, 80), ...sets(d, 'Seated Row (Machine)', 4, 90), ...sets(d, 'Back Extension (Machine)', 3, 90)];
    for (const [offset, day] of [[0, push], [1, pull], [3, push], [4, pull]] as const) {
      const d = addDays(monday, offset);
      if (d <= until) rows.push(...day(d));
    }
  }
  return rows;
}

describe('the radar', () => {
  test('a usual week stays green: its highest point, Friday evening after the pull day, reads about 50%', () => {
    const rows = usualWeeks('2026-11-20');
    const r = jointRadar(rows, '2026-11-20', new Date(2026, 10, 20, 21));
    if (!r.ok) throw new Error('not enough data');
    const lumbar = r.joints.find((j) => j.joint === 'lumbar');
    expect(lumbar?.pct).toBeGreaterThan(45);
    expect(lumbar?.pct).toBeLessThan(55);
    expect(r.joints.every((j) => j.zone === 'safe')).toBe(true);
    expect(r.lastTrained).toBe('2026-11-20');
  });

  test('deadlifts on a pull day push the lower back into red, and lead the sources', () => {
    const rows = [...usualWeeks('2026-11-20'), ...sets('2026-11-20', 'Deadlift (Barbell)', 5, 140, 5)];
    const r = jointRadar(rows, '2026-11-20', new Date(2026, 10, 20, 21));
    if (!r.ok) throw new Error('not enough data');
    expect(r.joints.find((j) => j.joint === 'lumbar')?.zone).toBe('high');
    expect(r.sources[0]).toMatchObject({ exercise: 'Deadlift (Barbell)', joint: 'lumbar' });
    expect(r.sources).toHaveLength(3);
  });

  test('the same deadlifts the day after a pull day: moderate; two days later, back to safe', () => {
    const rows = [...usualWeeks('2026-11-17'), ...sets('2026-11-18', 'Deadlift (Barbell)', 5, 140, 5)];
    const next = jointRadar(rows, '2026-11-18', new Date(2026, 10, 18, 21));
    expect(next.ok && next.joints.find((j) => j.joint === 'lumbar')?.zone).toBe('moderate');
    const later = jointRadar(rows, '2026-11-20', new Date(2026, 10, 20, 17));
    expect(later.ok && later.joints.find((j) => j.joint === 'lumbar')?.zone).toBe('safe');
  });

  test('a joint that was never loaded reads 0', () => {
    const r = jointRadar(usualWeeks('2026-11-20'), '2026-11-20', new Date(2026, 10, 20, 21));
    expect(r.ok && r.joints.find((j) => j.joint === 'knee')).toEqual({ joint: 'knee', pct: 0, zone: 'safe' });
  });

  test('under 4 weeks of training or under 4 sessions: how much more it needs', () => {
    expect(jointRadar(usualWeeks('2026-10-16'), '2026-10-20', new Date(2026, 9, 20, 21))).toEqual({ ok: false, needDays: 13, needSessions: 0 });
    expect(jointRadar(sets('2026-09-01', 'Lat Pulldown (Cable)', 3), '2026-11-17', new Date(2026, 10, 17))).toEqual({
      ok: false,
      needDays: 0,
      needSessions: 4,
    });
    expect(jointRadar([], '2026-11-17', new Date())).toEqual({ ok: false, needDays: 28, needSessions: 4 });
  });

  test('zones: under 55 safe, 55 to 80 moderate, over 80 high', () => {
    expect([loadZone(54.9), loadZone(55), loadZone(80), loadZone(80.1)]).toEqual(['safe', 'moderate', 'moderate', 'high']);
  });
});
