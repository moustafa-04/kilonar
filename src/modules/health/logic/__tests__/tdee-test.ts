import { addDays } from '@/core/dates';

import { dataIsStale, estimateTdee, trendLagDays } from '../tdee';
import { computeTrend, type TrendPoint } from '../trend';

/** A trend rising 0.05 kg/day from 75 kg, weighed daily (unless skipped), starting 2026-09-01. */
function linearTrend(days: number, from = '2026-09-01', skipWeighIn: (i: number) => boolean = () => false): TrendPoint[] {
  return Array.from({ length: days }, (_, i) => ({
    date: addDays(from, i),
    weightKg: skipWeighIn(i) ? null : 75 + i * 0.05,
    trendKg: 75 + i * 0.05,
  }));
}

function kcalEveryDay(from: string, to: string, kcal: number, skip: string[] = []): Map<string, number> {
  const map = new Map<string, number>();
  for (let d = from; d <= to; d = addDays(d, 1)) if (!skip.includes(d)) map.set(d, kcal);
  return map;
}

const ALL = ['2026-08-01', '2026-10-31'] as const;

describe('estimateTdee', () => {
  const trend = linearTrend(50); // 09-01 … 10-20

  test('TDEE = avg kcal − Δtrend × 7700 / days, with food read 9 days before the last weight', () => {
    expect(trendLagDays(0.1)).toBe(9);
    const e = estimateTdee(kcalEveryDay(...ALL, 2500), trend, '2026-10-20');

    expect(e).toMatchObject({ startDate: '2026-09-14', endDate: '2026-10-11', windowDays: 28, loggedDays: 28 });
    // Δ over 28 days = 1.4 kg → 1.4 × 7700 / 28 = 385 kcal/day stored.
    expect(e?.trendChangeKg).toBeCloseTo(1.4);
    expect(e?.tdee).toBeCloseTo(2115);
    expect(e?.confidence).toBe('high');
    expect(e?.marginKcal).toBeGreaterThan(0);
    expect(e?.marginKcal).toBeLessThan(120);
    expect(e?.issues).toEqual([]);
  });

  test('a recent change in intake counts only once the trend can show it', () => {
    // Eats 2500 until 10-11, then 4000: those days are in the lag, so the food average stays 2500.
    const kcal = kcalEveryDay(...ALL, 2500);
    for (let d = '2026-10-12'; d <= '2026-10-20'; d = addDays(d, 1)) kcal.set(d, 4000);
    const e = estimateTdee(kcal, trend, '2026-10-20');
    expect(e?.avgKcal).toBe(2500);
    expect(e?.tdee).toBeCloseTo(2115);
    // But it is flagged: the water that follows will look like body mass.
    expect(e?.issues).toContain('intakeShift');
    expect(e?.confidence).toBe('medium');
    expect(e?.marginKcal).toBeGreaterThan(estimateTdee(kcalEveryDay(...ALL, 2500), trend, '2026-10-20')?.marginKcal ?? 0);
  });

  test('days without calories are flagged and skipped, never counted as 0', () => {
    const skip = ['2026-09-20', '2026-09-28', '2026-10-05', '2026-10-18'];
    const e = estimateTdee(kcalEveryDay(...ALL, 2500, skip), trend, '2026-10-20');

    expect(e?.missingDates).toEqual(skip); // 10-18 is in the lag, flagged so it can still be fixed.
    expect(e?.loggedDays).toBe(25);
    expect(e?.avgKcal).toBe(2500);
    expect(e?.tdee).toBeCloseTo(2115);
    expect(e?.confidence).toBe('medium');
    expect(e?.issues).toContain('missingFood');
  });

  test('a half-logged day is left out, not read as a low-calorie day', () => {
    const kcal = kcalEveryDay(...ALL, 2500);
    kcal.set('2026-10-01', 600);
    const e = estimateTdee(kcal, trend, '2026-10-20');
    expect(e?.incompleteDates).toEqual(['2026-10-01']);
    expect(e?.avgKcal).toBe(2500);
    expect(e?.loggedDays).toBe(27);
    expect(e?.issues).toContain('incompleteFood');
  });

  test('blocked: fewer than 14 logged days, or under 70% of the window', () => {
    const few = estimateTdee(kcalEveryDay('2026-09-29', '2026-10-20', 2500), trend, '2026-10-20');
    expect(few?.loggedDays).toBe(13);
    expect(few).toMatchObject({ confidence: 'insufficient', tdee: null, marginKcal: null });
    expect(few?.issues).toContain('fewFoodDays');

    const patchy = kcalEveryDay('2026-09-22', '2026-10-20', 2500); // 20 of 28 would pass; 18 doesn't.
    patchy.delete('2026-09-22');
    patchy.delete('2026-09-23');
    expect(estimateTdee(patchy, trend, '2026-10-20')?.tdee).toBeNull();
  });

  test('blocked: too few weigh-ins, or none near an end of the period', () => {
    const sparse = linearTrend(50, '2026-09-01', (i) => i % 4 !== 0);
    expect(estimateTdee(kcalEveryDay(...ALL, 2500), sparse, '2026-10-20')?.issues).toContain('fewWeighIns');

    // Weighed daily, but not in the last 8 days: the trend is just holding its old value.
    const stopped = linearTrend(50, '2026-09-01', (i) => i >= 42);
    const e = estimateTdee(kcalEveryDay(...ALL, 2500), stopped, '2026-10-20');
    expect(e?.issues).toContain('weighInGap');
    expect(e?.tdee).toBeNull();
  });

  test('right after a program starts: blocked, and it says why', () => {
    const e = estimateTdee(kcalEveryDay(...ALL, 2500), trend, '2026-10-20', { notBefore: '2026-10-05' });
    expect(e).toMatchObject({ startDate: '2026-10-05', windowDays: 7, tdee: null, confidence: 'insufficient' });
    expect(e?.issues).toContain('transition');

    const early = estimateTdee(kcalEveryDay(...ALL, 2500), trend, '2026-10-20', { notBefore: '2026-10-15' });
    expect(early).toMatchObject({ windowDays: 0, tdee: null, avgKcal: null });
  });

  test('a short history shrinks the window to the days the trend covers', () => {
    const short = linearTrend(26, '2026-09-25'); // 09-25 … 10-20
    const e = estimateTdee(kcalEveryDay(...ALL, 2500), short, '2026-10-20');
    expect(e).toMatchObject({ startDate: '2026-09-26', windowDays: 16, loggedDays: 16, confidence: 'medium' });
    expect(e?.tdee).toBeCloseTo(2115);
  });

  test('a one-day 2 kg spike barely moves it', () => {
    const weighIns = Array.from({ length: 50 }, (_, i) => ({ date: addDays('2026-09-01', i), weightKg: 75 + i * 0.05 }));
    const clean = estimateTdee(kcalEveryDay(...ALL, 2500), computeTrend(weighIns, 0.1), '2026-10-20');
    weighIns[49] = { date: '2026-10-20', weightKg: 79.45 };
    const spiked = estimateTdee(kcalEveryDay(...ALL, 2500), computeTrend(weighIns, 0.1), '2026-10-20');
    expect(Math.abs((spiked?.tdee ?? 0) - (clean?.tdee ?? 0))).toBeLessThan(60);
  });

  test('null without a trend before the end date', () => {
    expect(estimateTdee(new Map(), [], '2026-09-30')).toBeNull();
    expect(estimateTdee(new Map(), linearTrend(1, '2026-09-30'), '2026-09-30')).toBeNull();
  });
});

describe('dataIsStale', () => {
  const trend = linearTrend(50);
  test('fresh food and weights are not stale', () => {
    expect(dataIsStale(kcalEveryDay(...ALL, 2500), trend, '2026-10-20')).toBe(false);
  });
  test('no food log, or no weigh-ins, in the last two weeks is', () => {
    expect(dataIsStale(kcalEveryDay('2026-08-01', '2026-10-01', 2500), trend, '2026-10-20')).toBe(true);
    expect(dataIsStale(kcalEveryDay(...ALL, 2500), linearTrend(50, '2026-09-01', (i) => i > 38), '2026-10-20')).toBe(true);
  });
});
