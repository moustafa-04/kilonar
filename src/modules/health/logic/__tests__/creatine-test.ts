import { addDays, type IsoDate } from '@/core/dates';

import type { WeighIn } from '../../types';
import {
  type CreatineTrial,
  creatineVerdict,
  saturationOf,
  trialWater,
  type TrialWater,
  type VerdictInput,
  waistStatus,
  WATER_CAP_KG,
  waterByDate,
  waterOn,
  waterSplit,
} from '../creatine';
import type { PerformanceComparison } from '../creatine-performance';

const START = '2026-03-01';
const TDEE = 2500;
const trial = (over: Partial<CreatineTrial> = {}): CreatineTrial => ({
  id: 1,
  startDate: START,
  endDate: null,
  baselineTdee: TDEE,
  baselineSource: 'calibrated',
  ...over,
});
const day = (n: number) => addDays(START, n - 1);
const dosesFor = (days: readonly number[]) => new Set(days.map(day));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('saturation', () => {
  test('starts at 0 and is full after 22 doses', () => {
    expect(saturationOf(trial(), new Set(), day(1)).pct).toBe(0);
    expect(saturationOf(trial(), dosesFor([1]), day(1)).pct).toBeCloseTo(4.5, 0);
    expect(saturationOf(trial(), dosesFor(range(1, 21)), day(21)).pct).toBeGreaterThan(95);
    expect(saturationOf(trial(), dosesFor(range(1, 22)), day(22)).pct).toBeCloseTo(100);
    expect(saturationOf(trial(), dosesFor(range(1, 30)), day(30)).pct).toBe(100);
  });

  test('a missed day costs 3%, but today is not missed until it is over', () => {
    const taken = saturationOf(trial(), dosesFor(range(1, 10)), day(10)).pct;
    const notYet = saturationOf(trial(), dosesFor(range(1, 10)), day(11));
    expect(notYet.pct).toBeCloseTo(taken);
    expect(notYet.takenToday).toBe(false);
    expect(notYet.missedYesterday).toBe(false);

    const missed = saturationOf(trial(), dosesFor(range(1, 10)), day(12));
    expect(missed.pct).toBeCloseTo(taken - 3);
    expect(missed.missedYesterday).toBe(true);
    expect(missed.adherencePct).toBeCloseTo((10 / 11) * 100);
  });

  test('never below 0', () => {
    expect(saturationOf(trial(), new Set(), day(20)).pct).toBe(0);
  });

  test('75% comes with the 17th dose, later after missed days', () => {
    expect(saturationOf(trial(), dosesFor(range(1, 25)), day(25)).saturatedOn).toBe(day(17));
    expect(saturationOf(trial(), dosesFor([...range(1, 16), ...range(18, 25)]), day(25)).saturatedOn).toBe(day(19));
    expect(saturationOf(trial(), dosesFor(range(1, 10)), day(10)).saturatedOn).toBeNull();
  });

  test('an ended trial stops counting', () => {
    const ended = saturationOf(trial({ endDate: day(10) }), dosesFor(range(1, 10)), day(40));
    expect(ended.dayNumber).toBe(10);
    expect(ended.missedYesterday).toBe(false);
    expect(ended.pct).toBeCloseTo(saturationOf(trial(), dosesFor(range(1, 10)), day(10)).pct);
  });
});

describe('the waist', () => {
  const at = (n: number, cm: number) => ({ date: day(n), cm });

  test('stable means within 0.5 cm of its value at the start', () => {
    expect(waistStatus(trial(), [at(-3, 88), at(10, 88.5)], day(20))).toMatchObject({ state: 'stable', changeCm: 0.5, latestCm: 88.5 });
    expect(waistStatus(trial(), [at(-3, 88), at(10, 88.6)], day(20)).state).toBe('grew');
    expect(waistStatus(trial(), [at(-3, 88), at(10, 86)], day(20)).state).toBe('stable');
  });

  test('without a start value it asks; a reading in the first week can still be the start', () => {
    expect(waistStatus(trial(), [], day(5)).state).toBe('noBaseline');
    expect(waistStatus(trial(), [at(-40, 88)], day(5)).state).toBe('noBaseline');
    expect(waistStatus(trial(), [at(5, 88)], day(6))).toMatchObject({ state: 'noRecheck', baselineCm: 88 });
    expect(waistStatus(trial(), [at(5, 88), at(20, 88.2)], day(21)).state).toBe('stable');
    expect(waistStatus(trial(), [at(10, 88)], day(11)).state).toBe('noBaseline');
  });

  test('one jump taken before the bathroom waits for another reading to say the same', () => {
    const before = (n: number, cm: number) => ({ ...at(n, cm), bowel: 'before' as const });
    expect(waistStatus(trial(), [at(-3, 88), at(10, 88.2), before(20, 90)], day(21))).toMatchObject({ state: 'stable', latestCm: 88.2 });
    expect(waistStatus(trial(), [at(-3, 88), before(20, 90)], day(21)).state).toBe('noRecheck');
    expect(waistStatus(trial(), [at(-3, 88), before(20, 90), before(23, 90)], day(23)).state).toBe('grew');
    expect(waistStatus(trial(), [at(-3, 88), at(10, 88.2), { ...at(20, 90), bowel: 'after' }], day(21)).state).toBe('grew');
  });

  test('a later reading does not change an earlier day', () => {
    const waists = [at(-3, 88), at(20, 90)];
    expect(waistStatus(trial(), waists, day(19)).state).toBe('noRecheck');
    expect(waistStatus(trial(), waists, day(20)).state).toBe('grew');
  });
});

/** Daily weights from 14 days before the start: tissue from `kcal` above TDEE, plus planted water. */
function bodyOver(days: number, kcal: number, water: (n: number) => number) {
  const weighIns: WeighIn[] = [];
  const kcalByDate = new Map<IsoDate, number>();
  let mass = 80;
  for (let n = -13; n <= days; n++) {
    const date = day(n);
    weighIns.push({ date, weightKg: mass + water(n) });
    kcalByDate.set(date, kcal);
    mass += (kcal - TDEE) / 7700;
  }
  return { weighIns, kcalByDate };
}
const ramp = (kg: number, days: number) => (n: number) => (n < 1 ? 0 : (kg * Math.min(n, days)) / days);

describe('water in the weigh-ins', () => {
  test('a bulk is not water: gain the food explains stays tissue', () => {
    const { weighIns, kcalByDate } = bodyOver(40, 2900, () => 0);
    const water = waterByDate([trial()], weighIns, kcalByDate, []);
    expect(Math.max(0, ...water.values())).toBeLessThan(0.02);
  });

  test('a planted jump is found, on top of a bulk', () => {
    const { weighIns, kcalByDate } = bodyOver(40, 2900, ramp(1, 14));
    const water = waterByDate([trial()], weighIns, kcalByDate, []);
    expect(waterOn(water, weighIns, day(14))).toBeGreaterThan(0.7);
    expect(waterOn(water, weighIns, day(28))).toBeCloseTo(1, 1);
  });

  test('it stays in after the learning days, or the jump would re-enter the TDEE as tissue', () => {
    const { weighIns, kcalByDate } = bodyOver(70, 2900, ramp(1, 14));
    const water = waterByDate([trial()], weighIns, kcalByDate, []);
    expect(waterOn(water, weighIns, day(70))).toBeCloseTo(waterOn(water, weighIns, day(28)), 5);
  });

  test('never more than the cap', () => {
    const { weighIns, kcalByDate } = bodyOver(40, 2900, ramp(3, 14));
    const water = waterByDate([trial()], weighIns, kcalByDate, []);
    expect(waterOn(water, weighIns, day(30))).toBe(WATER_CAP_KG);
  });

  test('a waist that grew cancels it from that day, and earlier days stay as they were', () => {
    const { weighIns, kcalByDate } = bodyOver(30, 2900, ramp(1, 14));
    const without = waterByDate([trial()], weighIns, kcalByDate, []);
    const waists = [
      { date: day(-2), cm: 88 },
      { date: day(21), cm: 90 },
    ];
    const water = waterByDate([trial()], weighIns, kcalByDate, waists);
    expect(water.get(day(20))).toBe(without.get(day(20)));
    expect(water.has(day(21))).toBe(false);
    expect(water.has(day(30))).toBe(false);
  });

  test('more data never changes the past', () => {
    const { weighIns, kcalByDate } = bodyOver(40, 2900, ramp(1, 14));
    const all = waterByDate([trial()], weighIns, kcalByDate, []);
    const upToDay20 = weighIns.filter((w) => w.date <= day(20));
    const then = waterByDate([trial()], upToDay20, kcalByDate, []);
    expect(then.get(day(20))).toBeCloseTo(all.get(day(20)) ?? -1, 1);
  });

  test('after stopping, it leaves over 4 weeks', () => {
    const { weighIns, kcalByDate } = bodyOver(70, 2900, ramp(1, 14));
    const ended = trial({ endDate: day(30) });
    const water = waterByDate([ended], weighIns, kcalByDate, []);
    const atEnd = water.get(day(30)) ?? 0;
    expect(water.get(day(44))).toBeCloseTo(atEnd / 2);
    expect(water.has(day(58))).toBe(false);
    expect(water.has(day(70))).toBe(false);
  });

  test('without a starting expenditure or enough weights before, nothing is guessed', () => {
    const { weighIns, kcalByDate } = bodyOver(30, 2900, ramp(1, 14));
    expect(waterByDate([trial({ baselineTdee: null })], weighIns, kcalByDate, []).size).toBe(0);
    const afterStart = weighIns.filter((w) => w.date >= day(-1));
    expect(waterByDate([trial()], afterStart, kcalByDate, []).size).toBe(0);
  });

  test('a day with no food logged counts as a usual day, not as 0', () => {
    const { weighIns, kcalByDate } = bodyOver(30, 2900, () => 0);
    for (const n of [3, 4, 5, 6, 7, 8]) kcalByDate.delete(day(n));
    kcalByDate.set(day(10), 500);
    const water = waterByDate([trial()], weighIns, kcalByDate, []);
    expect(Math.max(0, ...water.values())).toBeLessThan(0.02);
  });

  test('the split adds up: water plus tissue is the whole gain', () => {
    const { weighIns, kcalByDate } = bodyOver(21, 2900, ramp(1, 14));
    const water = waterOn(waterByDate([trial()], weighIns, kcalByDate, []), weighIns, day(21));
    const split = waterSplit(trial(), weighIns, water, day(21));
    expect(split?.waterKg).toBeCloseTo(water);
    expect((split?.waterKg ?? 0) + (split?.tissueKg ?? 0)).toBeCloseTo(split?.totalKg ?? -1);
    expect(split?.tissueKg).toBeGreaterThan(0.8);
  });
});

describe('the water criterion, days 15 to 28', () => {
  const judged = (kg: number, waists: { date: IsoDate; cm: number }[] = [], last = 28) => {
    const { weighIns, kcalByDate } = bodyOver(last, 2900, ramp(kg, 14));
    return trialWater(trial(), weighIns, kcalByDate, waists, day(last));
  };
  const steady = [
    { date: day(-2), cm: 88 },
    { date: day(21), cm: 88 },
  ];

  test('levels', () => {
    expect(judged(1.1, steady)).toMatchObject({ level: 'clear', waistChecked: true, waistGrew: false });
    expect(judged(0.5, steady)?.level).toBe('slight');
    expect(judged(0, steady)?.level).toBe('none');
  });

  test('the gain from a growing waist is not water', () => {
    const grew = [
      { date: day(-2), cm: 88 },
      { date: day(21), cm: 89.5 },
    ];
    expect(judged(1.1, grew)).toMatchObject({ level: 'none', waistGrew: true });
  });

  test('a waist reading from before day 15 cannot confirm it', () => {
    const early = [
      { date: day(-2), cm: 88 },
      { date: day(10), cm: 88 },
    ];
    expect(judged(1.1, early)?.waistChecked).toBe(false);
    expect(judged(1.1, [])?.waistChecked).toBe(false);
  });
});

describe('the verdict', () => {
  const performance = (improved: boolean, enough = true) => ({ improved, enough }) as PerformanceComparison;
  const water = (level: TrialWater['level'], over: Partial<TrialWater> = {}): TrialWater => ({
    excessKg: 1,
    level,
    waistChecked: true,
    waistGrew: false,
    ...over,
  });
  const input = (over: Partial<VerdictInput> = {}): VerdictInput => ({
    dayNumber: 29,
    ended: false,
    adherencePct: 100,
    saturatedOn: day(17),
    water: water('clear'),
    performance: performance(true),
    ...over,
  });

  test('waits until after day 21', () => {
    expect(creatineVerdict(input({ dayNumber: 21 }))).toEqual({ state: 'waiting', daysLeft: 1 });
    expect(creatineVerdict(input({ dayNumber: 22 }))).toMatchObject({ state: 'ready', final: false });
    expect(creatineVerdict(input({ dayNumber: 28 }))).toMatchObject({ final: false });
    expect(creatineVerdict(input({ dayNumber: 29 }))).toMatchObject({ final: true });
    expect(creatineVerdict(input({ dayNumber: 25, ended: true }))).toMatchObject({ final: true });
  });

  test.each([
    ['clear', true, 'responder'],
    ['clear', false, 'partial'],
    ['slight', true, 'partial'],
    ['slight', false, 'partial'],
    ['none', true, 'partial'],
    ['none', false, 'nonResponder'],
  ] as const)('water %s, training better %s: %s', (level, improved, kind) => {
    expect(creatineVerdict(input({ water: water(level), performance: performance(improved) }))).toMatchObject({ kind });
  });

  test('no response under 90% adherence is no verdict on creatine', () => {
    const v = creatineVerdict(input({ water: water('none'), performance: performance(false), adherencePct: 85 }));
    expect(v).toMatchObject({ kind: 'lowAdherence' });
  });

  test('a response under 90% adherence still counts', () => {
    expect(creatineVerdict(input({ adherencePct: 80 }))).toMatchObject({ kind: 'responder' });
  });

  test('75% never reached: nothing to compare', () => {
    expect(creatineVerdict(input({ saturatedOn: null, performance: null }))).toMatchObject({ kind: 'lowAdherence' });
  });

  test('what is missing is named, never guessed', () => {
    expect(creatineVerdict(input({ water: null }))).toEqual({ state: 'missing', missing: ['weight'] });
    expect(creatineVerdict(input({ water: water('clear', { waistChecked: false }) }))).toEqual({
      state: 'missing',
      missing: ['waist'],
    });
    expect(creatineVerdict(input({ performance: performance(false, false) }))).toEqual({ state: 'missing', missing: ['workouts'] });
    expect(creatineVerdict(input({ water: null, performance: null }))).toEqual({ state: 'missing', missing: ['weight', 'workouts'] });
  });
});
