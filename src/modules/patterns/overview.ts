import type { Db } from '@/core/db/types';

import { latestRun, listFindings, type PatternRunSummary, type StoredFinding } from './repo';

export interface DiscoveriesOverview {
  run: PatternRunSummary | null;
  /** The latest run's findings, best first (👎 ones left out). */
  findings: StoredFinding[];
  /** New, stronger or weaker ones: this week's news, at most 3. */
  thisWeek: StoredFinding[];
}

const TOP = 3;

export async function loadDiscoveries(db: Db): Promise<DiscoveriesOverview> {
  const run = await latestRun(db);
  const findings = run ? await listFindings(db, run.id) : [];
  return { run, findings, thisWeek: findings.filter((f) => f.status !== 'repeat').slice(0, TOP) };
}
