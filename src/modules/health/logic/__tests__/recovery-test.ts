import { addDays } from '@/core/dates';

import { baselineFor, deloadCheck, type RecoveryInput, recoveryScore } from '../recovery';

/** 40 normal days from 2026-09-01: sleep 450/470 min, resting HR 58/60, training 1.00/0.98 every other day. */
function normalDays(): RecoveryInput[] {
  return Array.from({ length: 40 }, (_, i) => ({
    date: addDays('2026-09-01', i),
    sleepMin: i % 2 ? 470 : 450,
    restingHr: i % 2 ? 60 : 58,
    perf: i % 2 ? null : i % 4 ? 0.98 : 1,
  }));
}

const set = (days: RecoveryInput[], date: string, patch: Partial<RecoveryInput>) =>
  days.map((d) => (d.date === date ? { ...d, ...patch } : d));

describe('recovery', () => {
  test('baseline: median sleep, mean resting HR and training', () => {
    const b = baselineFor(normalDays(), '2026-09-01', '2026-09-30');
    expect(b).toMatchObject({ sleepMin: 460, restingHr: 59 });
    expect(b.perf).toBeCloseTo(0.99);
  });

  test('a normal day scores about 65', () => {
    const r = recoveryScore(normalDays(), '2026-10-10');
    expect(r.score).toBeGreaterThanOrEqual(60);
    expect(r.score).toBeLessThanOrEqual(70);
  });

  test('a good night and low resting HR score high; a bad one low', () => {
    const good = recoveryScore(set(normalDays(), '2026-10-10', { sleepMin: 530, restingHr: 54 }), '2026-10-10');
    const bad = recoveryScore(set(normalDays(), '2026-10-10', { sleepMin: 360, restingHr: 66 }), '2026-10-10');
    expect(good.score).toBeGreaterThan(80);
    expect(bad.score).toBeLessThan(45);
    expect(bad).toMatchObject({ sleepDeltaMin: -100, rhrDelta: 7 });
  });

  test('the drivers add up to the score, and say which way each signal pushed it', () => {
    const r = recoveryScore(set(normalDays(), '2026-10-10', { sleepMin: 360, restingHr: 54 }), '2026-10-10');
    const points = (signal: string) => r.drivers.find((d) => d.signal === signal)?.points ?? 0;
    expect(points('sleep')).toBeLessThan(0);
    expect(points('rhr')).toBeGreaterThan(0);
    const total = r.drivers.reduce((s, d) => s + d.points, 0);
    expect(Math.abs(65 + total - (r.score ?? 0))).toBeLessThanOrEqual(0.5);
  });

  test('without a week of history there is no score', () => {
    expect(recoveryScore(normalDays().slice(0, 3), '2026-09-03').score).toBeNull();
  });

  test('a week of short sleep, high resting HR and weaker lifts suggests a deload', () => {
    let days = normalDays();
    for (let i = 0; i < 7; i++) {
      const date = addDays('2026-10-04', i);
      days = set(days, date, { sleepMin: 400, restingHr: 63, perf: i % 2 ? null : 0.94 });
    }
    const check = deloadCheck(days, '2026-10-10');
    expect(check?.suggest).toBe(true);
    expect(check?.worseDays).toBe(7);
    expect(check?.sleepDeltaMin).toBe(-60);
    expect(check?.rhrDelta).toBe(4);
    const base = baselineFor(days, '2026-09-04', '2026-10-03').perf ?? 1;
    expect(check?.perfDeltaPct).toBeCloseTo((0.94 / base - 1) * 100);
  });

  test('one bad night is not a deload; neither is tiredness with strong lifts', () => {
    expect(deloadCheck(set(normalDays(), '2026-10-10', { sleepMin: 300, restingHr: 70 }), '2026-10-10')?.suggest).toBe(false);

    let tired = normalDays();
    for (let i = 0; i < 7; i++) tired = set(tired, addDays('2026-10-04', i), { sleepMin: 400, restingHr: 63 });
    expect(deloadCheck(tired, '2026-10-10')?.suggest).toBe(false);
  });

  test('a missing signal means no verdict', () => {
    const noHr = normalDays().map((d) => ({ ...d, restingHr: null }));
    expect(deloadCheck(noHr, '2026-10-10')).toBeNull();
  });
});
