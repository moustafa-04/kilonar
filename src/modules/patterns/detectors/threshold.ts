import type { MetricDef } from '@/core/modules/types';

import type { Series } from '../features';
import { pairLagged } from '../stats';
import type { DetectorId, TestResult } from '../types';

import { canPair, type DetectorContext, isDriver, isOutcome, lagsFor, shiftDate, testKey } from './common';
import { compareGroups } from './two-group';

/**
 * Days split by a human cut-off of A (e.g. under 6 h of sleep vs 7 h or
 * more; trained vs not), comparing B on day t + lag.
 */
function* splitTests(
  detector: DetectorId,
  a: MetricDef,
  aSeries: Series,
  cuts: readonly [number, number],
  { features, permutation }: DetectorContext,
): Generator<TestResult> {
  const [lo, hi] = cuts;
  const outcomes = [...features.defs.values()].filter((d) => d.kind === 'continuous' && isOutcome(d));
  for (const b of outcomes) {
    for (const lag of lagsFor(a)) {
      if (!canPair(a, b, lag)) continue;
      const { dates, x, y } = pairLagged(aSeries, features.relative.get(b.id) ?? new Map(), lag, shiftDate);
      const labels = x.map((v) => (v >= hi ? true : v < lo ? false : null));
      const result = compareGroups(dates, y, labels, ['low', 'high'], permutation);
      if (!result) continue;
      yield {
        key: testKey(detector, b.id, a.id, lag, `${lo}-${hi}`),
        detector,
        a: a.id,
        b: b.id,
        lag,
        ...result,
        params: { lo, hi },
      };
    }
  }
}

/** Drivers with cut-offs, and yes/no drivers (trained or not). */
export function* thresholdTests(context: DetectorContext): Generator<TestResult> {
  for (const a of context.features.defs.values()) {
    if (!isDriver(a)) continue;
    const cuts: [number, number] | null =
      a.kind === 'binary' ? [1, 1] : a.thresholds ? [a.thresholds[0], a.thresholds[1] ?? a.thresholds[0]] : null;
    if (!cuts) continue;
    yield* splitTests('threshold', a, context.features.raw.get(a.id) ?? new Map(), cuts, context);
  }
}

/** Two or more bad days in a row (e.g. short nights) vs a normal day. */
export function* streakTests(context: DetectorContext): Generator<TestResult> {
  for (const [id, series] of context.features.streaks) {
    const a = context.features.defs.get(id);
    if (!a || !isDriver(a)) continue;
    // streak 0 = a normal day; ≥ 2 = the second bad day in a row or later.
    yield* splitTests('streak', a, series, [1, 2], context);
  }
}
