import type { MetricDef } from '@/core/modules/types';

import { benjaminiHochberg } from './stats';
import type { Finding, TestResult } from './types';

/**
 * False-discovery rate accepted across all of a run's tests. The spec allows
 * up to 0.1; at 0.1, about 1 in 7 weekly runs on pure noise still showed a
 * chance "finding" (BH's expected rate), at 0.05 about half that.
 */
export const FDR_Q = 0.05;
/** Cliff's δ of a medium effect. */
export const MIN_EFFECT = 0.3;

/** The metric whose difference a test reports: the driver for PR context, else the outcome. */
export const reportedMetric = (t: TestResult) => (t.detector === 'prContext' ? t.a : t.b) ?? t.b;

/**
 * Worth telling: a medium standardized effect, or a difference at least
 * the metric's minimum (20 min of sleep, 1000 steps…). A change of level
 * needs both, since a long series makes tiny shifts significant.
 */
export function meaningful(t: TestResult, def: MetricDef | undefined): boolean {
  const big = Math.abs(t.effect) >= MIN_EFFECT;
  const enough = def !== undefined && Math.abs(t.diff) >= def.minEffect;
  return t.detector === 'changePoint' ? big && enough : big || enough;
}

/** Which findings say the same thing (the same pair at another lag or cut-off): only the best is kept. */
export function similarityKey(t: Pick<TestResult, 'detector' | 'a' | 'b'>): string {
  if (t.detector === 'weekday' || t.detector === 'changePoint') return `${t.detector}|${t.b}`;
  return `pair|${[t.a ?? '', t.b].sort().join('|')}`;
}

export interface RankingInput {
  /** 0–1: lower for a finding shown recently (see novelty in the history). */
  novelty?: (t: TestResult) => number;
  /** e.g. 1.2 after 👍, 0.3 after 🤷, 0 after 👎 on a similar finding. */
  feedback?: (t: TestResult) => number;
}

/**
 * Benjamini–Hochberg over every test of the run, then the gates (q, size,
 * stability), then score = (1 − q) × |effect| × novelty × feedback, best
 * of each similar group, highest first.
 */
export function rankFindings(
  tests: readonly TestResult[],
  defs: ReadonlyMap<string, MetricDef>,
  input: RankingInput = {},
): Finding[] {
  const qs = benjaminiHochberg(tests.map((t) => t.p));
  const best = new Map<string, Finding>();
  tests.forEach((t, i) => {
    const q = qs[i] ?? 1;
    if (q > FDR_Q || !t.stable || !meaningful(t, defs.get(reportedMetric(t)))) return;
    const score = (1 - q) * Math.min(1, Math.abs(t.effect)) * (input.novelty?.(t) ?? 1) * (input.feedback?.(t) ?? 1);
    if (score <= 0) return;
    const key = similarityKey(t);
    const current = best.get(key);
    if (!current || score > current.score) best.set(key, { ...t, q, score });
  });
  return [...best.values()].sort((a, b) => b.score - a.score);
}
