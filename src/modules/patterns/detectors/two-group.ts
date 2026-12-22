import type { IsoDate } from '@/core/dates';

import { cliffsDelta, mean, type PermutationOptions, twoGroupPermutationP, welchApproxP } from '../stats';

import { dateRange, group, MIN_GROUP, MIN_PAIRED, SCREEN_P, stableAcrossHalves, type TwoGroupFields } from './common';

const MIN_GROUP_PER_HALF = 3;

/**
 * Compares `values` of days labelled high vs low (labels: true = high,
 * false = low, null = neither). Null when a group is too small.
 */
export function compareGroups(
  dates: readonly IsoDate[],
  values: readonly number[],
  labels: readonly (boolean | null)[],
  ids: [low: string, high: string],
  permutation: PermutationOptions,
): TwoGroupFields | null {
  const pick = (indexes: readonly number[], label: boolean) =>
    indexes.filter((i) => labels[i] === label).map((i) => values[i] ?? 0);
  const all = values.map((_, i) => i);
  const high = pick(all, true);
  const low = pick(all, false);
  if (high.length < MIN_GROUP || low.length < MIN_GROUP || high.length + low.length < MIN_PAIRED) return null;

  const approx = welchApproxP(high, low);
  const diff = mean(high) - mean(low);
  const p = approx > SCREEN_P ? approx : twoGroupPermutationP(high, low, permutation).p;
  const used = all.filter((i) => labels[i] !== null);
  return {
    n: used.length,
    p,
    effect: cliffsDelta(high, low),
    diff,
    groups: [group(ids[0], low), group(ids[1], high)],
    stable: stableAcrossHalves(
      used.map((i) => dates[i] ?? ''),
      cliffsDelta(high, low),
      (half) => {
        const indexes = half.map((k) => used[k] ?? 0);
        const h = pick(indexes, true);
        const l = pick(indexes, false);
        return h.length < MIN_GROUP_PER_HALF || l.length < MIN_GROUP_PER_HALF ? null : cliffsDelta(h, l);
      },
    ),
    ...dateRange(used.map((i) => dates[i] ?? '')),
  };
}
