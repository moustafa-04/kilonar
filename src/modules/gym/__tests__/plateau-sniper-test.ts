import { addDays } from '@/core/dates';
import type { FuelCheck } from '@/core/modules/types';

import { diagnose, findPlateaus, type Plateau, plateauWhy } from '../logic/plateau-sniper';
import type { Session } from '../logic/strength';
import { e1rm } from '../logic/strength';

const DATE = '2026-11-22';

/** One weekly session per entry, the last one a week before DATE: [weight, reps, sets]. */
function weekly(exercise: string, tops: [number, number, number][]): Session[] {
  return tops.map(([weightKg, reps, sets], i) => ({
    exercise,
    variant: 'جمعة',
    date: addDays(DATE, -7 * (tops.length - i)),
    bestE1rm: e1rm(weightKg, reps),
    top: { weightKg, reps },
    sets,
    tonnageKg: weightKg * reps * sets,
    setsText: [],
  }));
}

describe('finding plateaus', () => {
  test('three sessions in a row with no better e1RM and no more reps at the same weight', () => {
    const rows = weekly('Lat Pulldown (Cable)', [[75, 10, 4], [79, 10, 4], [79, 9, 4], [79, 10, 4], [79, 10, 3]]);
    expect(findPlateaus(rows, DATE)).toEqual([
      {
        exercise: 'Lat Pulldown (Cable)',
        variant: 'جمعة',
        stalled: 3,
        from: addDays(DATE, -21),
        to: addDays(DATE, -7),
        bestE1rm: e1rm(79, 10),
        lastE1rm: e1rm(79, 10),
        top: { weightKg: 79, reps: 10 },
      },
    ]);
  });

  test('one more rep at the same weight is progress, so is a better e1RM', () => {
    expect(findPlateaus(weekly('Seated Row (Machine)', [[90, 10, 4], [90, 10, 4], [90, 10, 4], [90, 11, 4]]), DATE)).toEqual([]);
    expect(findPlateaus(weekly('Seated Row (Machine)', [[90, 10, 4], [90, 10, 4], [90, 10, 4], [95, 10, 4]]), DATE)).toEqual([]);
  });

  test('a heavier top set that is not a better e1RM is not progress', () => {
    const p = findPlateaus(weekly('Chest Press (Machine)', [[73, 12, 4], [73, 12, 4], [76, 9, 4], [76, 9, 4]]), DATE);
    expect(p[0]?.stalled).toBe(3);
  });

  test('too few sessions, or not done in the last 3 weeks: not a main exercise now', () => {
    expect(findPlateaus(weekly('Face Pull', [[30, 15, 3], [30, 15, 3], [30, 15, 3]]), DATE)).toEqual([]);
    const old = weekly('Face Pull', [[30, 15, 3], [30, 15, 3], [30, 15, 3], [30, 15, 3]]).map((s) => ({ ...s, date: addDays(s.date, -30) }));
    expect(findPlateaus(old, DATE)).toEqual([]);
  });
});

const plateau = (over: Partial<Plateau> = {}): Plateau => ({
  exercise: 'Lat Pulldown (Cable)',
  variant: 'جمعة',
  stalled: 3,
  from: '2026-11-01',
  to: '2026-11-15',
  bestE1rm: 105,
  lastE1rm: 105,
  top: { weightKg: 79, reps: 10 },
  ...over,
});
const check = (over: Partial<FuelCheck> = {}): FuelCheck => ({
  days: 17,
  loggedDays: 16,
  kcalRatio: 0.98,
  proteinGPerKg: 1.9,
  strainedDays: 1,
  judgedDays: 17,
  compliance: 0.9,
  ...over,
});

describe('fuel or training', () => {
  test('calories over 10% short, protein under 1.6 g/kg, or a third of the days strained: fuel and recovery first', () => {
    expect(diagnose(plateau(), check({ kcalRatio: 0.86 }))).toEqual({ kind: 'fuel', reasons: ['kcal'], fix: null });
    expect(diagnose(plateau(), check({ proteinGPerKg: 1.4, strainedDays: 6 }))).toEqual({ kind: 'fuel', reasons: ['protein', 'recovery'], fix: null });
  });

  test('only what fell short is named: someone whose nights nobody measures never hears that sleep is why', () => {
    const why = (over: Partial<FuelCheck>) => plateauWhy(diagnose(plateau(), check(over)));
    expect(why({ kcalRatio: 0.86, proteinGPerKg: 1.4, judgedDays: 0, strainedDays: 0, compliance: null })).toBe('food');
    expect(why({ strainedDays: 6 })).toBe('recovery');
    expect(why({ kcalRatio: 0.86, strainedDays: 6 })).toBe('both');
    expect(why({})).toBeNull();
  });

  test('well fed and rested: the training itself, with a fix by the rep range', () => {
    expect(diagnose(plateau(), check())).toEqual({ kind: 'training', reasons: [], fix: 'micro' });
    expect(diagnose(plateau({ top: { weightKg: 25, reps: 14 } }), check()).fix).toBe('heavier');
    expect(diagnose(plateau({ top: { weightKg: 100, reps: 5 } }), check()).fix).toBe('lighter');
    expect(diagnose(plateau({ stalled: 5 }), check()).fix).toBe('deload');
  });

  test('food logged on under half the days and nothing short: cannot tell', () => {
    expect(diagnose(plateau(), check({ loggedDays: 6, kcalRatio: null, proteinGPerKg: null }))).toEqual({ kind: 'unknown', reasons: [], fix: null });
    expect(diagnose(plateau(), null).kind).toBe('unknown');
  });
});
