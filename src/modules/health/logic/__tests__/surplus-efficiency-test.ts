import { addDays } from '@/core/dates';
import type { LiftSession } from '@/core/modules/types';

import { efficiencyVerdict, strengthChange, surplusEfficiency } from '../surplus-efficiency';
import type { TrendPoint } from '../trend';

const DATE = '2026-10-26';

/** A trend from 30 days before DATE, linear from `startKg` to `endKg` over the last 14 days. */
function trend(startKg: number, endKg: number): TrendPoint[] {
  return Array.from({ length: 31 }, (_, i) => {
    const date = addDays(DATE, i - 30);
    const k = Math.max(0, i - 16) / 14;
    return { date, weightKg: startKg + k * (endKg - startKg), trendKg: startKg + k * (endKg - startKg) };
  });
}

/** Three main lifts, each 100 kg 10 and 3 days before the window and `after` kg twice inside it. */
function lifts(after: number, main = true): LiftSession[] {
  return ['bench', 'row', 'squat'].flatMap((series) =>
    [-24, -17, -10, -3].map((d) => ({
      date: addDays(DATE, d),
      series,
      label: series,
      e1rm: d < -14 ? 100 : after,
      volumeKg: 1000,
      main,
    })),
  );
}

describe('surplus efficiency', () => {
  test('weight and strength up: lean gain', () => {
    const r = surplusEfficiency(trend(80, 80.4), DATE, lifts(102), DATE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.weightPct).toBeCloseTo(0.5);
    expect(r.value.strengthPct).toBeCloseTo(2);
    expect(r.value.lifts).toBe(3);
    expect(r.value.verdict).toBe('leanGain');
  });

  test('weight up > 0.5% and strength flat: warning', () => {
    const r = surplusEfficiency(trend(80, 80.8), DATE, lifts(100), DATE);
    expect(r.ok && r.value.verdict).toBe('weightWithoutStrength');
  });

  test('verdict boundaries', () => {
    expect(efficiencyVerdict(0, 3)).toBe('notGaining');
    expect(efficiencyVerdict(-0.4, -1)).toBe('notGaining');
    expect(efficiencyVerdict(0.01, 0.01)).toBe('leanGain');
    expect(efficiencyVerdict(0.5, 0)).toBe('watch');
    expect(efficiencyVerdict(0.51, 0)).toBe('weightWithoutStrength');
    expect(efficiencyVerdict(0.9, -2)).toBe('weightWithoutStrength');
  });

  test('strength compares each lift with its own last session before the window', () => {
    // The 100 kg session 10 days before the window start is the reference, not the 24-day-old one.
    const sessions = lifts(105).map((s) => (s.date === addDays(DATE, -24) ? { ...s, e1rm: 50 } : s));
    expect(strengthChange(sessions, addDays(DATE, -14), DATE)?.pct).toBeCloseTo(5);
  });

  test('isolation lifts and lifts without a reference are left out', () => {
    expect(strengthChange(lifts(110, false), addDays(DATE, -14), DATE)).toBeNull();
    const onlyInside = lifts(102).filter((s) => s.date > addDays(DATE, -14));
    expect(strengthChange(onlyInside, addDays(DATE, -14), DATE)).toBeNull();
  });

  test('missing data is reported, never thrown', () => {
    expect(surplusEfficiency([], null, [], DATE)).toEqual({ ok: false, missing: 'weight' });
    // Less than 14 days of trend.
    expect(surplusEfficiency(trend(80, 81).slice(-10), DATE, lifts(102), DATE)).toEqual({ ok: false, missing: 'weight' });
    // Stale weigh-ins.
    expect(surplusEfficiency(trend(80, 81), addDays(DATE, -9), lifts(102), DATE)).toEqual({ ok: false, missing: 'weight' });
    expect(surplusEfficiency(trend(80, 81), DATE, [], DATE)).toEqual({ ok: false, missing: 'strength' });
  });
});
