import { daysBetween } from '@/core/dates';

import { cliffsDelta, fastRng, fastShuffle, gumbelTailP, mean, permutationTest } from '../stats';
import { MIN_EFFECT } from '../ranking';
import type { TestResult } from '../types';

import { type DetectorContext, group, isOutcome, testKey } from './common';

/** At least this many observations on each side of a change. */
export const MIN_SEGMENT = 14;
const MIN_OBSERVATIONS = 60;
/** Shuffled in blocks of a week, so day-to-day correlation doesn't fake a shift. */
const BLOCK = 7;
/** An event this close to the change is offered as context. */
const EVENT_WINDOW_DAYS = 10;

/**
 * max over splits of |mean after − mean before| / pooled SD × √(n₁n₂/n), and
 * where. Sum and sum of squares don't change under shuffling, so one pass
 * with running sums is enough.
 */
export function bestSplit(values: ArrayLike<number>): { stat: number; index: number } {
  const n = values.length;
  let total = 0;
  let totalSq = 0;
  for (let i = 0; i < n; i++) {
    const v = values[i] as number;
    total += v;
    totalSq += v * v;
  }
  let s1 = 0;
  let q1 = 0;
  let best = { stat: 0, index: -1 };
  for (let k = 1; k <= n - MIN_SEGMENT; k++) {
    const v = values[k - 1] ?? 0;
    s1 += v;
    q1 += v * v;
    if (k < MIN_SEGMENT) continue;
    const n2 = n - k;
    const m1 = s1 / k;
    const m2 = (total - s1) / n2;
    const ss = q1 - k * m1 * m1 + (totalSq - q1) - n2 * m2 * m2;
    const sd = Math.sqrt(Math.max(ss, 1e-12) / (n - 2));
    const stat = (Math.abs(m2 - m1) / sd) * Math.sqrt((k * n2) / n);
    if (stat > best.stat) best = { stat, index: k };
  }
  return best;
}

/** A lasting shift in a metric's level ("since ~3 Oct your steps dropped 25%"), with what changed around then. */
export function* changePointTests({ features, permutation }: DetectorContext): Generator<TestResult> {
  for (const b of features.defs.values()) {
    if (b.kind !== 'continuous' || b.changePoint === false || !isOutcome(b)) continue;
    const series = features.raw.get(b.id) ?? new Map<string, number>();
    const dates = [...series.keys()].sort();
    if (dates.length < MIN_OBSERVATIONS) continue;
    const values = dates.map((d) => series.get(d) ?? 0);
    const { stat, index } = bestSplit(values);
    if (index < 0) continue;

    const before = values.slice(0, index);
    const after = values.slice(index);
    const effect = cliffsDelta(after, before);
    const diff = mean(after) - mean(before);

    // A shift too small to report can't become a finding: skip the expensive test (p = 1 still counts in the FDR).
    let p = 1;
    if (Math.abs(effect) >= MIN_EFFECT && Math.abs(diff) >= b.minEffect) {
      // Blocks are index ranges into `source`; a shuffle copies them in a new order into `work`.
      const source = Float64Array.from(values);
      const blockCount = Math.ceil(values.length / BLOCK);
      const order = Array.from({ length: blockCount }, (_, i) => i);
      const work = new Float64Array(values.length);
      const rng = fastRng(permutation.random);
      const result = permutationTest(
        stat,
        () => {
          fastShuffle(order, rng);
          let k = 0;
          for (let b = 0; b < blockCount; b++) {
            const start = (order[b] as number) * BLOCK;
            const end = Math.min(start + BLOCK, source.length);
            for (let i = start; i < end; i++) work[k++] = source[i] as number;
          }
          return bestSplit(work).stat;
        },
        permutation,
        true,
      );
      p = result.hits === 0 ? Math.min(result.p, gumbelTailP(stat, result.stats ?? [])) : result.p;
    }

    const date = dates[index] ?? '';
    const event = features.events
      .filter((e) => Math.abs(daysBetween(e.date, date)) <= EVENT_WINDOW_DAYS)
      .sort((x, y) => Math.abs(daysBetween(x.date, date)) - Math.abs(daysBetween(y.date, date)))[0];
    const m1 = mean(before);

    yield {
      key: testKey('changePoint', b.id, '', 0, date.slice(0, 7)),
      detector: 'changePoint',
      b: b.id,
      lag: 0,
      n: values.length,
      p,
      effect,
      diff,
      groups: [group('before', before), group('after', after)],
      // A single split has no halves to compare; the block permutation is the guard.
      stable: true,
      from: dates[0] ?? '',
      to: dates.at(-1) ?? '',
      params: {
        date,
        ...(m1 !== 0 ? { pct: (diff / Math.abs(m1)) * 100 } : {}),
        ...(event ? { event: event.label, eventDate: event.date } : {}),
      },
    };
  }
}
