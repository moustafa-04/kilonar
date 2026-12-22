import { addDays, type IsoDate } from '@/core/dates';
import type { LiftSession } from '@/core/modules/types';

import { carbConfidence, carbPerformance, relativeVolumeByDay, type TrainingDay } from '../logic/carb-performance';
import { mulberry32 } from '../stats';

/** 40 training days every other day; carbs the day before alternate low/high in a shuffled order. */
function data(effectPct: number, seed = 3) {
  const r = mulberry32(seed);
  const carbs = new Map<IsoDate, number>();
  const days: TrainingDay[] = [];
  for (let i = 0; i < 40; i++) {
    const date = addDays('2026-01-02', i * 2);
    const high = r() < 0.5;
    carbs.set(addDays(date, -1), high ? 320 + r() * 60 : 160 + r() * 60);
    // Same-day carbs carry no signal.
    carbs.set(date, 200 + r() * 150);
    const noise = (r() - 0.5) * 0.02;
    days.push({ date, perf: 0.97 + noise + (high ? effectPct / 100 : 0), volume: 1 + (high ? effectPct / 100 : 0) });
  }
  return { carbs, days };
}

describe('carbs and performance', () => {
  test('a planted effect of the previous day is found, with its size', () => {
    const { carbs, days } = data(3);
    const r = carbPerformance(carbs, days);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.signal.lag).toBe(1);
    expect(r.signal.perfDiffPct).toBeGreaterThan(2);
    expect(r.signal.perfDiffPct).toBeLessThan(4.5);
    // The median split puts a few high days in the low half, so a little less than the planted 3%.
    expect(r.signal.volumeDiffPct).toBeGreaterThan(1.5);
    expect(r.signal.volumeDiffPct).toBeLessThanOrEqual(3);
    expect(r.signal.medianCarbsG).toBeGreaterThan(200);
    expect(r.signal.medianCarbsG).toBeLessThan(330);
    expect(carbConfidence(r.signal.p)).toBe('clear');
  });

  test('no effect: small difference, not called clear', () => {
    const { carbs, days } = data(0, 11);
    const r = carbPerformance(carbs, days);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Math.abs(r.signal.perfDiffPct)).toBeLessThan(1);
    expect(carbConfidence(r.signal.p)).not.toBe('clear');
  });

  test('too few sessions with logged carbs: says how many there are', () => {
    const { carbs, days } = data(3);
    const r = carbPerformance(carbs, days.slice(0, 8));
    expect(r).toEqual({ ok: false, sessions: 8 });
  });

  test('unlogged or barely logged days are skipped, not treated as low-carb', () => {
    const { carbs, days } = data(3);
    const gaps = new Map([...carbs].map(([d, c], i) => [d, i % 3 === 0 ? 5 : c]));
    const r = carbPerformance(gaps, [...days, { date: '2027-01-01', perf: null, volume: null }]);
    if (!r.ok) return expect(r.sessions).toBeLessThan(40);
    expect(r.signal.sessions).toBeLessThan(40);
    expect(carbPerformance(new Map(), days)).toEqual({ ok: false, sessions: 0 });
  });

  test('relative volume: each exercise against its own usual', () => {
    const s = (date: string, series: string, volumeKg: number): LiftSession => ({ date, series, label: series, volumeKg, e1rm: 100, main: true });
    const v = relativeVolumeByDay([
      s('2026-01-01', 'legs', 4000),
      s('2026-01-03', 'legs', 4000),
      s('2026-01-05', 'legs', 6000),
      s('2026-01-02', 'curl', 400),
      s('2026-01-04', 'curl', 400),
      s('2026-01-06', 'curl', 200),
    ]);
    expect(v.get('2026-01-01')).toBe(1);
    expect(v.get('2026-01-05')).toBe(1.5);
    expect(v.get('2026-01-06')).toBe(0.5);
  });
});
