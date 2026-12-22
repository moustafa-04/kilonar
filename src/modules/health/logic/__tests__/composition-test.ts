import type { BowelState } from '../../types';
import { compositionCheck } from '../composition';
import type { TrendPoint } from '../trend';

const m = (date: string, waistCm: number | null, bowelState: BowelState | null = null) => ({
  date,
  waistCm,
  bowelState,
  neckCm: null,
  chestCm: null,
  armCm: null,
  thighCm: null,
  calfCm: null,
});

const trend: TrendPoint[] = [
  { date: '2026-09-20', weightKg: 80, trendKg: 80 },
  { date: '2026-10-03', weightKg: 80.4, trendKg: 80.2 },
  { date: '2026-10-17', weightKg: 81, trendKg: 80.8 },
  { date: '2026-10-18', weightKg: 81, trendKg: 80.82 },
];

describe('compositionCheck', () => {
  test('+1 cm waist in 2 weeks during a bulk is too fast', () => {
    const check = compositionCheck([m('2026-10-03', 88), m('2026-10-17', 89)], trend, 'bulk', 0.5);

    expect(check).toMatchObject({ startDate: '2026-10-03', endDate: '2026-10-17', days: 14, waistChangeCm: 1, warn: true });
    expect(check?.waistCmPerMonth).toBeCloseTo(30 / 14);
    expect(check?.weightChangeKg).toBeCloseTo(0.6);
  });

  test('within the limit, no warning', () => {
    const check = compositionCheck([m('2026-09-19', 88), m('2026-10-17', 88.3)], trend, 'bulk', 0.5);
    expect(check?.warn).toBe(false);
    expect(check?.days).toBe(28);
  });

  test('uses the measurement closest to 4 weeks back, not the oldest', () => {
    const check = compositionCheck(
      [m('2026-08-01', 80), m('2026-09-19', 88), m('2026-10-03', 88.5), m('2026-10-17', 89)],
      trend,
      'bulk',
      0.5,
    );
    expect(check?.startDate).toBe('2026-09-19');
  });

  test('only warns during a bulk', () => {
    expect(compositionCheck([m('2026-10-03', 88), m('2026-10-17', 89)], trend, 'cut', 0.5)?.warn).toBe(false);
    expect(compositionCheck([m('2026-10-03', 88), m('2026-10-17', 89)], trend, null, 0.5)?.warn).toBe(false);
  });

  test('needs two waist measurements at least 2 weeks apart', () => {
    expect(compositionCheck([m('2026-10-17', 89)], trend, 'bulk', 0.5)).toBeNull();
    expect(compositionCheck([m('2026-10-10', 88), m('2026-10-17', 89)], trend, 'bulk', 0.5)).toBeNull();
    expect(compositionCheck([m('2026-10-03', null), m('2026-10-17', 89)], trend, 'bulk', 0.5)).toBeNull();
  });

  describe('before and after the bathroom', () => {
    test('with none marked, or all marked the same, the pace is the last against the first as always', () => {
      const waists = [m('2026-09-19', 88), m('2026-10-03', 90), m('2026-10-17', 88.4)];
      const plain = compositionCheck(waists, trend, 'bulk', 0.5);
      expect(plain?.waistChangeCm).toBeCloseTo(0.4);
      expect(compositionCheck(waists.map((w) => ({ ...w, bowelState: 'after' as const })), trend, 'bulk', 0.5)?.waistChangeCm).toBeCloseTo(0.4);
    });

    test('a waist before the bathroom pulls the trend half as hard as one after it', () => {
      const at = (state: BowelState) =>
        compositionCheck([m('2026-09-19', 88, 'after'), m('2026-10-03', 88, 'after'), m('2026-10-17', 91, state)], trend, 'bulk', 0.5)?.waistCmPerMonth ?? 0;
      expect(at('before')).toBeLessThan(at('after'));
      expect(at('before')).toBeGreaterThan(0);
    });

    test('a jump in one waist before the bathroom warns of nothing until another confirms it', () => {
      const jump = [m('2026-09-19', 88), m('2026-10-03', 88.1), m('2026-10-17', 90, 'before')];
      expect(compositionCheck(jump, trend, 'bulk', 0.5)).toMatchObject({ warn: false, unconfirmed: true });
      // The next one, also before the bathroom, says the same: confirmed.
      expect(compositionCheck([...jump, m('2026-10-24', 90.2, 'before')], trend, 'bulk', 0.5)).toMatchObject({ warn: true, unconfirmed: false });
      // Taken after the bathroom, the same jump counts at once.
      expect(compositionCheck([...jump.slice(0, 2), m('2026-10-17', 90, 'after')], trend, 'bulk', 0.5)).toMatchObject({ warn: true, unconfirmed: false });
      // Unknown counts as it always did.
      expect(compositionCheck([...jump.slice(0, 2), m('2026-10-17', 90)], trend, 'bulk', 0.5)).toMatchObject({ warn: true, unconfirmed: false });
    });

    test('a steady rise measured before the bathroom every time is still a rise', () => {
      const steady = [m('2026-09-19', 88, 'before'), m('2026-10-03', 88.6, 'before'), m('2026-10-17', 89.2, 'before')];
      expect(compositionCheck(steady, trend, 'bulk', 0.5)).toMatchObject({ warn: true, unconfirmed: false });
    });
  });

  test('weight change is null when the trend starts after the first measurement', () => {
    const check = compositionCheck([m('2026-09-01', 88), m('2026-10-17', 89)], trend, 'bulk', 0.5);
    expect(check?.weightChangeKg).toBeNull();
  });
});
