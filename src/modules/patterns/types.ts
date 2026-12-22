import type { IsoDate } from '@/core/dates';

export type DetectorId = 'relationship' | 'threshold' | 'streak' | 'weekday' | 'changePoint' | 'prContext';

/** One group in a comparison, for the sentence and the small bar chart. */
export interface FindingGroup {
  /** e.g. 'low' / 'high', a weekday number as a string, 'before' / 'after', 'pr' / 'normal'. */
  id: string;
  mean: number;
  n: number;
}

/** One statistical test the detectors ran; a finding is a test that passed every gate. */
export interface TestResult {
  /** Stable identity across weekly runs: detector|a|b|lag|params. */
  key: string;
  detector: DetectorId;
  /** The explaining metric (absent for weekday and change-point). */
  a?: string;
  /** The metric whose difference is reported. */
  b: string;
  /** b is measured `lag` days after a. */
  lag: number;
  /** Paired days (or observations) behind the test. */
  n: number;
  p: number;
  /** Standardized effect: Spearman ρ or Cliff's δ, −1…1. */
  effect: number;
  /** Difference in the reported metric's unit (high − low, weekday − others, after − before, PR − normal). */
  diff: number;
  groups: FindingGroup[];
  /** Same direction in both halves of the data. */
  stable: boolean;
  from: IsoDate;
  to: IsoDate;
  /** Detector details: cut-offs, the weekday, the change date, a nearby event… */
  params: Record<string, number | string>;
}

export interface Finding extends TestResult {
  q: number;
  score: number;
}
