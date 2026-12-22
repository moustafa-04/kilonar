import {
  cliffsDelta,
  mean,
  pairLagged,
  spearman,
  spearmanApproxP,
  spearmanPermutationP,
  tertileGroups,
} from '../stats';
import type { TestResult } from '../types';

import {
  canPair,
  dateRange,
  type DetectorContext,
  group,
  isDriver,
  isOutcome,
  lagsFor,
  MIN_GROUP,
  MIN_PAIRED,
  SCREEN_P,
  shiftDate,
  stableAcrossHalves,
  testKey,
} from './common';

/** Only correlations at least this strong (and plausible, see SCREEN_P) get the full permutation test. */
const SCREEN_RHO = 0.15;

/**
 * A(t) vs B(t + lag), each as a deviation from the recent usual, for
 * drivers without cut-offs (those go to the threshold detector). Tested
 * with Spearman; reported as the top third of A days vs the bottom third.
 */
export function* relationshipTests({ features, permutation }: DetectorContext): Generator<TestResult> {
  const defs = [...features.defs.values()].filter((d) => d.kind === 'continuous');
  // A driver with human cut-offs is tested once, by the threshold detector: the same question twice
  // would only cost power in the FDR correction.
  for (const a of defs.filter((d) => isDriver(d) && !d.thresholds)) {
    for (const b of defs.filter(isOutcome)) {
      for (const lag of lagsFor(a)) {
        if (!canPair(a, b, lag)) continue;
        const { dates, x, y } = pairLagged(
          features.relative.get(a.id) ?? new Map(),
          features.relative.get(b.id) ?? new Map(),
          lag,
          shiftDate,
        );
        if (x.length < MIN_PAIRED) continue;

        const rho = spearman(x, y);
        if (!Number.isFinite(rho)) continue;
        const { low, high } = tertileGroups(x);
        if (low.length < MIN_GROUP || high.length < MIN_GROUP) continue;
        const lowY = low.map((i) => y[i] ?? 0);
        const highY = high.map((i) => y[i] ?? 0);

        const approx = spearmanApproxP(rho, x.length);
        // Weak or implausible ones keep their cheap p: still counted in the FDR correction.
        const p =
          Math.abs(rho) < SCREEN_RHO || approx > SCREEN_P ? approx : spearmanPermutationP(x, y, permutation).p;

        yield {
          key: testKey('relationship', b.id, a.id, lag),
          detector: 'relationship',
          a: a.id,
          b: b.id,
          lag,
          n: x.length,
          p,
          effect: cliffsDelta(highY, lowY),
          diff: mean(highY) - mean(lowY),
          groups: [group('low', lowY), group('high', highY)],
          stable: stableAcrossHalves(dates, rho, (half) =>
            half.length < MIN_PAIRED / 2
              ? null
              : spearman(
                  half.map((i) => x[i] ?? 0),
                  half.map((i) => y[i] ?? 0),
                ),
          ),
          ...dateRange(dates),
          params: { rho },
        };
      }
    }
  }
}
