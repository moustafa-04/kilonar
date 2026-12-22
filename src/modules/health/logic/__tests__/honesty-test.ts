import { addDays } from '@/core/dates';

import { accuracyOf, energyChecks, paceCheck } from '../honesty';
import type { TrendPoint } from '../trend';

const START = '2026-09-01';
const DATE = '2026-11-23';
/** A trend gaining 0.05 kg a day (0.35 a week) from 75 kg. */
const trend: TrendPoint[] = [];
for (let i = 0, d = START; d <= DATE; i++, d = addDays(d, 1)) trend.push({ date: d, weightKg: null, trendKg: 75 + 0.05 * i });

const eating = (from: string, days: number, kcal: number) => {
  const map = new Map<string, number>();
  for (let i = 0; i < days; i++) map.set(addDays(from, i), kcal);
  return map;
};

describe('did the maintenance estimate predict the scale?', () => {
  const base = { trend, lagDays: 9, date: DATE, settledFrom: () => undefined };

  test('eating 385 kcal over a 2,500 estimate predicts the 0.35 kg the trend gained: no error', () => {
    const checks = energyChecks({ ...base, checkIns: [{ weekStart: '2026-10-31', tdee: 2500 }], kcalByDate: eating('2026-10-31', 7, 2885) });
    expect(checks).toHaveLength(1);
    expect(checks[0]?.predictedKg).toBeCloseTo(0.35);
    expect(checks[0]?.actualKg).toBeCloseTo(0.35);
    expect(checks[0]?.errorKcal).toBeCloseTo(0);
  });

  test('eating at the estimate while gaining 0.35 kg a week: the estimate was 385 kcal a day too high', () => {
    const [week] = energyChecks({ ...base, checkIns: [{ weekStart: '2026-10-31', tdee: 2500 }], kcalByDate: eating('2026-10-31', 7, 2500) });
    expect(week?.errorKcal).toBeCloseTo(385);
    expect(accuracyOf(week?.errorKcal ?? 0)).toBe('off');
  });

  test('left out: a week the trend cannot show yet, one with under 5 days logged, one still settling into a program', () => {
    const kcalByDate = eating('2026-10-01', 60, 2885);
    const checkIns = [
      { weekStart: '2026-11-14', tdee: 2500 },
      { weekStart: '2026-10-24', tdee: 2500 },
      { weekStart: '2026-10-17', tdee: null },
    ];
    expect(energyChecks({ ...base, checkIns, kcalByDate }).map((c) => c.weekStart)).toEqual(['2026-10-24']);
    expect(energyChecks({ ...base, checkIns, kcalByDate: eating('2026-10-24', 4, 2885) })).toEqual([]);
    expect(energyChecks({ ...base, checkIns, kcalByDate, settledFrom: () => '2026-10-31' })).toEqual([]);
  });

  test('the last four weeks at most, oldest first', () => {
    const checkIns = Array.from({ length: 6 }, (_, i) => ({ weekStart: addDays('2026-09-26', 7 * i), tdee: 2500 }));
    const checks = energyChecks({ ...base, checkIns, kcalByDate: eating('2026-09-20', 70, 2885) });
    expect(checks.map((c) => c.weekStart)).toEqual(['2026-10-10', '2026-10-17', '2026-10-24', '2026-10-31']);
  });

  test('accuracy: under 100 kcal a day accurate, under 200 fair', () => {
    expect([accuracyOf(-90), accuracyOf(150), accuracyOf(-250)]).toEqual(['accurate', 'fair', 'off']);
  });
});

describe('the pace forecast, four weeks on', () => {
  test('a steady pace lands where it said', () => {
    const p = paceCheck(trend, DATE);
    expect(p?.from).toBe('2026-10-26');
    expect(p?.predictedKg).toBeCloseTo(p?.actualKg ?? 0, 1);
  });

  test('without the history: nothing to check', () => {
    expect(paceCheck(trend.slice(0, 20), DATE)).toBeNull();
  });
});
