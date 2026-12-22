import { addDays } from '@/core/dates';
import type { TrainingSignal } from '@/core/modules/types';

import { readinessFor, recoveryReasons, smartDeload } from '../readiness';
import type { RecoveryScore } from '../recovery';

const DATE = '2026-10-26';

const history = (scores: (number | null)[]): RecoveryScore[] =>
  scores.map((score, i) => ({
    date: addDays(DATE, i - scores.length + 1),
    score,
    sleepDeltaMin: null,
    rhrDelta: null,
    perfDeltaPct: null,
    drivers: [],
  }));

const signals = (...indexes: number[]): TrainingSignal[] =>
  indexes.map((index, i) => ({ date: addDays(DATE, (i - indexes.length + 1) * 3), index, samples: 3 }));

describe('readiness', () => {
  test('bands', () => {
    expect(readinessFor(100)).toBe('peak');
    expect(readinessFor(75)).toBe('peak');
    expect(readinessFor(74)).toBe('moderate');
    expect(readinessFor(50)).toBe('moderate');
    expect(readinessFor(49)).toBe('strained');
    expect(readinessFor(0)).toBe('strained');
  });
});

describe('why recovery is low', () => {
  const day = (score: number | null, patch: Partial<RecoveryScore>): RecoveryScore => ({
    date: DATE,
    score,
    sleepDeltaMin: null,
    rhrDelta: null,
    perfDeltaPct: null,
    drivers: [],
    ...patch,
  });

  test('names what pulled it down, the biggest first', () => {
    const r = day(45, {
      sleepDeltaMin: -60,
      rhrDelta: 4,
      perfDeltaPct: 1,
      drivers: [
        { signal: 'sleep', points: -8 },
        { signal: 'rhr', points: -14 },
        { signal: 'perf', points: 2 },
      ],
    });
    expect(recoveryReasons(r)).toEqual([
      { signal: 'rhr', amount: 4 },
      { signal: 'sleep', amount: 60 },
    ]);
  });

  test('a signal that barely moved it is left out', () => {
    const r = day(55, {
      sleepDeltaMin: -50,
      rhrDelta: 0.4,
      drivers: [
        { signal: 'sleep', points: -9 },
        { signal: 'rhr', points: -1 },
      ],
    });
    expect(recoveryReasons(r)).toEqual([{ signal: 'sleep', amount: 50 }]);
  });

  test('when everything is a little low, it still names the biggest', () => {
    const r = day(59, {
      sleepDeltaMin: -5,
      rhrDelta: 0.5,
      drivers: [
        { signal: 'sleep', points: -1.5 },
        { signal: 'rhr', points: -1 },
      ],
    });
    expect(recoveryReasons(r)).toEqual([{ signal: 'sleep', amount: 5 }]);
  });

  test('a normal or good day, or no score, needs no reason', () => {
    const drivers = [{ signal: 'sleep' as const, points: -3 }];
    expect(recoveryReasons(day(60, { sleepDeltaMin: -20, drivers }))).toEqual([]);
    expect(recoveryReasons(day(80, { sleepDeltaMin: 20, drivers: [] }))).toEqual([]);
    expect(recoveryReasons(day(null, {}))).toEqual([]);
  });
});

describe('smart deload', () => {
  test('4 low days and 2 sessions without progress', () => {
    const d = smartDeload(history([70, 50, 48, 54, 40]), signals(1.02, 0.99, 1), DATE);
    expect(d?.scores).toEqual([50, 48, 54, 40]);
    expect(d?.sessionsPct[0]).toBeCloseTo(-1);
    expect(d?.sessionsPct[1]).toBeCloseTo(0);
  });

  test('only 3 low days, or a 55, is not enough', () => {
    expect(smartDeload(history([70, 50, 48, 40]), signals(0.98, 0.97), DATE)).toBeNull();
    expect(smartDeload(history([55, 50, 48, 40]), signals(0.98, 0.97), DATE)).toBeNull();
  });

  test('a missing day breaks the streak', () => {
    expect(smartDeload(history([50, null, 48, 40]), signals(0.98, 0.97), DATE)).toBeNull();
    expect(smartDeload([], signals(0.98, 0.97), DATE)).toBeNull();
  });

  test('still getting stronger: no deload', () => {
    expect(smartDeload(history([50, 50, 48, 40]), signals(0.98, 1.01), DATE)).toBeNull();
  });

  test('needs two recent sessions', () => {
    expect(smartDeload(history([50, 50, 48, 40]), signals(0.98), DATE)).toBeNull();
    const old: TrainingSignal[] = [
      { date: addDays(DATE, -20), index: 0.95, samples: 3 },
      { date: addDays(DATE, -2), index: 0.97, samples: 3 },
    ];
    expect(smartDeload(history([50, 50, 48, 40]), old, DATE)).toBeNull();
  });
});
