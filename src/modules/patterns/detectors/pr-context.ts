import { pairLagged } from '../stats';
import type { TestResult } from '../types';

import { canPair, type DetectorContext, isDriver, isOutcome, shiftDate, testKey } from './common';
import { compareGroups } from './two-group';

/** The day itself and the day before (e.g. calories the day before a record). */
const PR_LAGS = [0, 1] as const;

/**
 * What yes/no outcome days (personal-record days) have in common: each
 * driver on those days vs on the other days where the outcome is known
 * (other training days). The reported difference is in the driver's unit.
 */
export function* prContextTests({ features, permutation }: DetectorContext): Generator<TestResult> {
  const drivers = [...features.defs.values()].filter((d) => d.kind === 'continuous' && isDriver(d));
  for (const b of features.defs.values()) {
    if (b.kind !== 'binary' || !isOutcome(b)) continue;
    for (const a of drivers) {
      for (const lag of PR_LAGS) {
        if (!canPair(a, b, lag)) continue;
        const { dates, x, y } = pairLagged(features.raw.get(a.id) ?? new Map(), features.raw.get(b.id) ?? new Map(), lag, shiftDate);
        const result = compareGroups(
          dates,
          x,
          y.map((v) => v >= 1),
          ['normal', 'pr'],
          permutation,
        );
        if (!result) continue;
        yield { key: testKey('prContext', b.id, a.id, lag), detector: 'prContext', a: a.id, b: b.id, lag, ...result, params: {} };
      }
    }
  }
}
