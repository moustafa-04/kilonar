import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadMetricCatalog } from '@/core/modules/active-modules';

import { changePointTests } from './detectors/change-point';
import type { DetectorContext } from './detectors/common';
import { prContextTests } from './detectors/pr-context';
import { relationshipTests } from './detectors/relationship';
import { streakTests, thresholdTests } from './detectors/threshold';
import { weekdayTests } from './detectors/weekday';
import { buildFeatures, type FeatureTable } from './features';
import { type RankingInput, rankFindings } from './ranking';
import { mulberry32 } from './stats';
import type { Finding, TestResult } from './types';

const SEED = 20260101;
const PERMUTATIONS = 1000;
/** Give the UI a frame after this many tests, so a run never freezes the app. */
const YIELD_EVERY = 25;

const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export interface PatternRun {
  tests: TestResult[];
  findings: Finding[];
  ms: number;
}

/** Runs every detector over the feature table: all tests, then the ranked findings. */
export async function detectPatterns(
  features: FeatureTable,
  ranking: RankingInput = {},
  options: { yieldToUi?: boolean } = {},
): Promise<PatternRun> {
  const started = Date.now();
  const context: DetectorContext = {
    features,
    permutation: { random: mulberry32(SEED), maxPermutations: PERMUTATIONS },
  };
  const detectors = [relationshipTests, thresholdTests, streakTests, weekdayTests, changePointTests, prContextTests];
  const tests: TestResult[] = [];
  for (const detector of detectors) {
    for (const test of detector(context)) {
      tests.push(test);
      if (options.yieldToUi !== false && tests.length % YIELD_EVERY === 0) await nextFrame();
    }
  }
  return { tests, findings: rankFindings(tests, features.defs, ranking), ms: Date.now() - started };
}

/** Loads every module's metrics for [from, to] and runs the detectors. */
export async function runPatterns(db: Db, from: IsoDate, to: IsoDate, ranking: RankingInput = {}): Promise<PatternRun> {
  const catalog = await loadMetricCatalog(db, from, to);
  return detectPatterns(buildFeatures(catalog, from, to), ranking);
}
