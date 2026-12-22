import { weekdayOf } from '@/core/dates';

import { cliffsDelta, groupsPermutationP, kruskalWallisApproxP, mean } from '../stats';
import type { TestResult } from '../types';

import { dateRange, type DetectorContext, group, MIN_GROUP, MIN_PAIRED, SCREEN_P, stableAcrossHalves, testKey } from './common';

const MIN_WEEKDAYS = 3;

/** Does a metric depend on the day of the week? Reports the most different weekday vs the rest. */
export function* weekdayTests({ features, permutation }: DetectorContext): Generator<TestResult> {
  for (const b of features.defs.values()) {
    if (b.kind !== 'continuous' || b.weekday === false) continue;
    const series = features.relative.get(b.id) ?? new Map<string, number>();
    const dates = [...series.keys()];
    const byDay = new Map<number, number[]>();
    for (const d of dates) {
      const list = byDay.get(weekdayOf(d)) ?? [];
      list.push(series.get(d) ?? 0);
      byDay.set(weekdayOf(d), list);
    }
    const days = [...byDay].filter(([, v]) => v.length >= MIN_GROUP);
    const usedDates = dates.filter((d) => days.some(([day]) => day === weekdayOf(d)));
    if (days.length < MIN_WEEKDAYS || usedDates.length < MIN_PAIRED) continue;

    const groups = days.map(([, v]) => v);
    const approx = kruskalWallisApproxP(groups);
    const p = approx > SCREEN_P ? approx : groupsPermutationP(groups, permutation).p;
    const all = days.flatMap(([, v]) => v);
    const overall = mean(all);
    const [day, values] = days.reduce((best, cur) =>
      Math.abs(mean(cur[1]) - overall) > Math.abs(mean(best[1]) - overall) ? cur : best,
    );
    const others = days.filter(([d]) => d !== day).flatMap(([, v]) => v);
    const diff = mean(values) - mean(others);

    yield {
      key: testKey('weekday', b.id, '', 0, String(day)),
      detector: 'weekday',
      b: b.id,
      lag: 0,
      n: all.length,
      p,
      effect: cliffsDelta(values, others),
      diff,
      groups: days.sort(([x], [y]) => x - y).map(([d, v]) => group(String(d), v)),
      stable: stableAcrossHalves(usedDates, cliffsDelta(values, others), (half) => {
        const halfDates = half.map((i) => usedDates[i] ?? '');
        const on = halfDates.filter((d) => weekdayOf(d) === day).map((d) => series.get(d) ?? 0);
        const off = halfDates.filter((d) => weekdayOf(d) !== day).map((d) => series.get(d) ?? 0);
        return on.length < 3 || off.length < 3 ? null : cliffsDelta(on, off);
      }),
      ...dateRange(usedDates),
      params: { weekday: day },
    };
  }
}
