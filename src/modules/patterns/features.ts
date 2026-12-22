import { addDays, type IsoDate } from '@/core/dates';
import type { MetricCatalog } from '@/core/modules/active-modules';
import type { MetricDef, MetricEvent } from '@/core/modules/types';

import { median } from './stats';

/** Days of history a value is compared with. */
export const BASELINE_DAYS = 28;
const MIN_BASELINE_VALUES = 7;

export type Series = Map<IsoDate, number>;

/**
 * The daily feature table. Comparing raw levels of two drifting series
 * (weight going up in a bulk, lifts going up over months) finds "patterns"
 * that are just two trends, so the detectors compare each day with its own
 * recent normal instead: `relative` = value − median of the previous 28 days.
 */
export interface FeatureTable {
  from: IsoDate;
  to: IsoDate;
  defs: Map<string, MetricDef>;
  /** As measured. */
  raw: Map<string, Series>;
  /** Deviation from the recent usual (or the raw value for binary and already-relative metrics). */
  relative: Map<string, Series>;
  /** Days in a row below `streakBelow`, for metrics that define it. */
  streaks: Map<string, Series>;
  events: MetricEvent[];
}

/** Value − median of the same metric over the previous BASELINE_DAYS days (needs 7 values there). */
export function deviationFromBaseline(series: Series): Series {
  const dates = [...series.keys()].sort();
  const out: Series = new Map();
  let start = 0;
  for (let i = 0; i < dates.length; i++) {
    const date = dates[i] ?? '';
    const windowStart = addDays(date, -BASELINE_DAYS);
    while ((dates[start] ?? '') < windowStart) start++;
    if (i - start < MIN_BASELINE_VALUES) continue;
    const prior: number[] = [];
    for (let k = start; k < i; k++) prior.push(series.get(dates[k] ?? '') ?? 0);
    out.set(date, (series.get(date) ?? 0) - median(prior));
  }
  return out;
}

/** Consecutive days (ending on each date) with a value below `below`; a missing day breaks the run. */
export function streakSeries(series: Series, below: number): Series {
  const out: Series = new Map();
  for (const date of [...series.keys()].sort()) {
    const value = series.get(date) ?? 0;
    out.set(date, value < below ? (out.get(addDays(date, -1)) ?? 0) + 1 : 0);
  }
  return out;
}

export function buildFeatures(catalog: MetricCatalog, from: IsoDate, to: IsoDate): FeatureTable {
  const defs = new Map(catalog.defs.map((d) => [d.id, d]));
  const raw = new Map<string, Series>();
  const relative = new Map<string, Series>();
  const streaks = new Map<string, Series>();
  for (const def of catalog.defs) {
    const all = catalog.values.get(def.id) ?? new Map<IsoDate, number>();
    const inRange: Series = new Map([...all].filter(([d, v]) => d >= from && d <= to && Number.isFinite(v)));
    raw.set(def.id, inRange);
    relative.set(def.id, def.kind === 'binary' || def.detrended ? inRange : deviationFromBaseline(inRange));
    if (def.streakBelow !== undefined) streaks.set(def.id, streakSeries(inRange, def.streakBelow));
  }
  return { from, to, defs, raw, relative, streaks, events: catalog.events };
}
