import { addDays } from '@/core/dates';
import type { LiftSet } from '@/core/modules/types';

import { comparePerformance, repsAtSameLoad } from '../creatine-performance';

const START = '2026-03-01';
const SATURATED = addDays(START, 16);
const LAST = addDays(START, 27);
const before = { from: addDays(START, -14), to: addDays(START, -1) };
const after = { from: SATURATED, to: LAST };

const set = (date: string, series: string, weightKg: number, reps: number): LiftSet => ({
  date,
  series,
  weightKg,
  reps,
  e1rm: weightKg * (1 + reps / 30),
});

describe('reps at the same load', () => {
  const inside = addDays(START, -5);
  const later = addDays(START, 20);

  test('compares each exercise only at its own load', () => {
    const sets = [
      set(inside, 'a', 80, 8),
      set(later, 'a', 80, 9),
      set(inside, 'b', 40, 10),
      set(later, 'b', 40, 11),
      set(inside, 'c', 60, 6),
      set(later, 'c', 60, 7),
      // A different load after: no pair.
      set(later, 'c', 65, 3),
    ];
    expect(repsAtSameLoad(sets, before, after)).toMatchObject({ gain: 1, pairs: 3, before: 8, after: 9 });
  });

  test('13 reps after is the improvement itself, so it counts', () => {
    const sets = ['a', 'b', 'c'].flatMap((s) => [set(inside, s, 80, 12), set(later, s, 80, 13)]);
    expect(repsAtSameLoad(sets, before, after)?.gain).toBe(1);
  });

  test('loads outside 6–12 reps before are left out', () => {
    const sets = ['a', 'b', 'c'].flatMap((s) => [set(inside, s, 80, 4), set(later, s, 80, 5)]);
    expect(repsAtSameLoad(sets, before, after)).toBeNull();
  });

  test('too few pairs say nothing', () => {
    const sets = ['a', 'b'].flatMap((s) => [set(inside, s, 80, 8), set(later, s, 80, 12)]);
    expect(repsAtSameLoad(sets, before, after)).toBeNull();
  });
});

/** Weekly sessions of 4 lifts from 12 weeks before the start, with reps by date. */
function log(reps: (date: string) => number, weight: (date: string) => number = () => 80): LiftSet[] {
  const sets: LiftSet[] = [];
  for (let d = -84; d <= 27; d += 7) {
    const date = addDays(START, d);
    for (const series of ['a', 'b', 'c', 'd']) {
      for (let i = 0; i < 3; i++) sets.push(set(date, series, weight(date), reps(date)));
    }
  }
  return sets;
}

describe('before vs after 75%', () => {
  test('the prior range is as long and as far before the baseline', () => {
    const c = comparePerformance([], START, SATURATED, LAST);
    expect(c.before).toEqual(before);
    expect(c.after).toEqual(after);
    expect(c.prior.to < c.before.from || c.prior.to <= c.before.to).toBe(true);
    expect(c.enough).toBe(false);
    expect(c.improved).toBe(false);
  });

  test('a new jump in reps is improvement', () => {
    const c = comparePerformance(log((d) => (d >= SATURATED ? 10 : 8)), START, SATURATED, LAST);
    expect(c.enough).toBe(true);
    expect(c.reps?.gain).toBe(2);
    expect(c.improved).toBe(true);
    expect(c.lastSession).toBe(addDays(START, 21));
  });

  test('flat training is not', () => {
    const c = comparePerformance(log(() => 8), START, SATURATED, LAST);
    expect(c.reps?.gain).toBe(0);
    expect(c.improved).toBe(false);
  });

  test('progress already being made is not credited to creatine', () => {
    // One more rep every 3 weeks, the whole time.
    const steady = (d: string) => 6 + (Date.parse(d) - Date.parse(addDays(START, -84))) / (21 * 86_400_000);
    const c = comparePerformance(log(steady), START, SATURATED, LAST);
    expect(c.reps?.gain ?? 0).toBeGreaterThan(0);
    expect(c.improved).toBe(false);
  });

  test('a slump before the trial does not make a normal month look like a response', () => {
    const slump = (d: string) => (d >= before.from && d <= before.to ? 8 : 8.5);
    const c = comparePerformance(log(slump), START, SATURATED, LAST);
    expect(c.improved).toBe(false);
  });

  test('more load with the same reps counts through 1RM and volume together', () => {
    const c = comparePerformance(log(() => 8, (d) => (d >= SATURATED ? 90 : 80)), START, SATURATED, LAST);
    expect(c.reps).toBeNull();
    expect(c.e1rm?.pct).toBeCloseTo(12.5);
    expect(c.volume?.pct).toBeCloseTo(12.5);
    expect(c.improved).toBe(true);
  });

  test('one exercise on a new machine (12.5 → 63 kg) moves nothing', () => {
    const sets = [
      ...log(() => 8),
      set(addDays(START, -5), 'jump', 12.5, 8),
      set(addDays(START, 20), 'jump', 63, 8),
    ];
    const c = comparePerformance(sets, START, SATURATED, LAST);
    expect(c.e1rm?.pct).toBe(0);
    expect(c.improved).toBe(false);
  });

  test('sessions older than the import are simply absent', () => {
    const c = comparePerformance(log(() => 8).filter((s) => s.date < SATURATED), START, SATURATED, LAST);
    expect(c.enough).toBe(false);
    expect(c.lastSession).toBeNull();
  });
});
