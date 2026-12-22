import { addDays, type IsoDate } from '@/core/dates';
import type { MetricDef } from '@/core/modules/types';

import { mean, type PermutationOptions } from '../stats';
import type { FeatureTable } from '../features';
import type { DetectorId, FindingGroup, TestResult } from '../types';

/** Minimum paired days for any test, and per group in a comparison. */
export const MIN_PAIRED = 20;
export const MIN_GROUP = 8;
/**
 * Tests whose quick analytic p is above this keep it instead of running
 * 1000 shuffles: they can't survive the FDR correction anyway, and their p
 * still counts in it. Only promising tests pay for the exact answer.
 */
export const SCREEN_P = 0.2;
/** Lags a driver is tested at: same day and next day, or up to its `maxLag`. */
export const lagsFor = (a: MetricDef): number[] => [0, 1, 2].filter((lag) => lag <= (a.maxLag ?? 1));

export interface DetectorContext {
  features: FeatureTable;
  permutation: PermutationOptions;
}

export const isDriver = (d: MetricDef) => d.role === 'driver' || d.role === 'both';
export const isOutcome = (d: MetricDef) => d.role === 'outcome' || d.role === 'both';

/**
 * Pairs that are trivially related are never tested: a metric with itself
 * or its own family (kcal vs kcal-over-target), and on the same day, a
 * metric with what it's built from (recovery vs last night's sleep).
 */
export function canPair(a: MetricDef, b: MetricDef, lag: number): boolean {
  if (a.id === b.id || a.family === b.family) return false;
  if (lag === 0 && (a.blocks?.includes(b.family) || b.blocks?.includes(a.family))) return false;
  return true;
}

export const shiftDate = (date: IsoDate, days: number) => addDays(date, days);

export function testKey(detector: DetectorId, b: string, a = '', lag = 0, extra = ''): string {
  return [detector, a, b, lag, extra].join('|');
}

/** The dates in two halves (by time), as index lists into `dates`. */
export function halves(dates: readonly IsoDate[]): [number[], number[]] {
  const order = dates.map((d, i) => [d, i] as const).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  const mid = Math.floor(order.length / 2);
  return [order.slice(0, mid).map(([, i]) => i), order.slice(mid).map(([, i]) => i)];
}

/**
 * Replicates in both halves of the data: each half alone shows the effect
 * in the same direction and at least `minHalf` strong (standardized: ρ or
 * Cliff's δ). A fluke from one stretch of time rarely does; this is what
 * keeps pure noise near zero findings after the FDR correction.
 */
export const MIN_HALF_EFFECT = 0.15;

export function stableAcrossHalves(
  dates: readonly IsoDate[],
  overall: number,
  effectOf: (indexes: readonly number[]) => number | null,
): boolean {
  if (overall === 0) return false;
  return halves(dates).every((half) => {
    const e = effectOf(half);
    return e !== null && Math.sign(e) === Math.sign(overall) && Math.abs(e) >= MIN_HALF_EFFECT;
  });
}

export const group = (id: string, values: readonly number[]): FindingGroup => ({ id, mean: mean(values), n: values.length });

export function dateRange(dates: readonly IsoDate[]): { from: IsoDate; to: IsoDate } {
  let from = dates[0] ?? '';
  let to = from;
  for (const d of dates) {
    if (d < from) from = d;
    if (d > to) to = d;
  }
  return { from, to };
}

/** Two-group comparison result fields shared by threshold, streak and PR-context tests. */
export type TwoGroupFields = Pick<TestResult, 'n' | 'p' | 'effect' | 'diff' | 'groups' | 'stable' | 'from' | 'to'>;
