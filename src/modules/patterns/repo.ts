import { addDays, type IsoDate, today } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';
import { getActiveModules, loadMetricCatalog } from '@/core/modules/active-modules';
import type { MetricArea, MetricDef } from '@/core/modules/types';

import { buildFeatures } from './features';
import { reportedMetric, similarityKey } from './ranking';
import { detectPatterns } from './run';
import { PATTERN_FEEDBACK, PATTERN_FINDINGS, PATTERN_RUNS } from './tables';
import type { Finding, TestResult } from './types';

/** How far back each search looks. */
const DATA_DAYS = 730;
/** A finding shown within this many days isn't news again… */
const NOVELTY_DAYS = 56;
/** …unless its effect changed by at least this much (relative). */
const NOTABLE_CHANGE = 0.5;
/** Runs this recent are "the same week" (a second search shouldn't make everything old news). */
const SAME_WEEK_DAYS = 6;

export type Vote = 'useful' | 'known' | 'wrong';
export type FindingStatus = 'new' | 'stronger' | 'weaker' | 'repeat';

const VOTE_WEIGHT: Record<Vote, number> = { useful: 1.2, known: 0.3, wrong: 0 };
const STATUS_WEIGHT: Record<FindingStatus, number> = { new: 1, stronger: 0.9, weaker: 0.9, repeat: 0.25 };

export interface StoredFinding extends Finding {
  similarity: string;
  area: MetricArea;
  status: FindingStatus;
  vote: Vote | null;
}

export interface PatternRunSummary {
  id: number;
  runAt: string;
  dataFrom: IsoDate;
  dataTo: IsoDate;
  tests: number;
  findings: number;
  newFindings: number;
  ms: number;
}

interface RunRow {
  id: number;
  run_at: string;
  data_from: string;
  data_to: string;
  tests: number;
  findings: number;
  new_findings: number;
  ms: number;
}

const toRun = (r: RunRow): PatternRunSummary => ({
  id: r.id,
  runAt: r.run_at,
  dataFrom: r.data_from,
  dataTo: r.data_to,
  tests: r.tests,
  findings: r.findings,
  newFindings: r.new_findings,
  ms: r.ms,
});

/** Every metric definition the active modules offer, by id. */
export function metricDefs(): Map<string, MetricDef> {
  return new Map(
    getActiveModules()
      .flatMap((m) => m.metrics ?? [])
      .flatMap((g) => g.metrics)
      .map((d) => [d.id, d]),
  );
}

export async function latestRun(db: Db): Promise<PatternRunSummary | null> {
  const row = await db.first<RunRow>(`SELECT * FROM ${PATTERN_RUNS} ORDER BY id DESC LIMIT 1`);
  return row ? toRun(row) : null;
}

async function votes(db: Db): Promise<Map<string, Vote>> {
  const rows = await db.all<{ similarity: string; vote: Vote }>(`SELECT similarity, vote FROM ${PATTERN_FEEDBACK}`);
  return new Map(rows.map((r) => [r.similarity, r.vote]));
}

/** The latest run's findings, best first, with their votes. 👎 ones are left out. */
export async function listFindings(db: Db, runId: number): Promise<StoredFinding[]> {
  const [rows, voteMap] = await Promise.all([
    db.all<{ payload: string; similarity: string; area: MetricArea; status: FindingStatus; score: number }>(
      `SELECT payload, similarity, area, status, score FROM ${PATTERN_FINDINGS} WHERE run_id = ? ORDER BY score DESC`,
      [runId],
    ),
    votes(db),
  ]);
  return rows.flatMap((r) => {
    const vote = voteMap.get(r.similarity) ?? null;
    if (vote === 'wrong') return [];
    const finding = JSON.parse(r.payload) as Finding;
    return [{ ...finding, score: r.score, similarity: r.similarity, area: r.area, status: r.status, vote }];
  });
}

export async function saveVote(db: Db, similarity: string, vote: Vote | null, now: Date = new Date()): Promise<void> {
  if (vote === null) await db.run(`DELETE FROM ${PATTERN_FEEDBACK} WHERE similarity = ?`, [similarity]);
  else {
    await db.run(
      `INSERT INTO ${PATTERN_FEEDBACK} (similarity, vote, voted_at) VALUES (?, ?, ?)
       ON CONFLICT(similarity) DO UPDATE SET vote = excluded.vote, voted_at = excluded.voted_at`,
      [similarity, vote, now.toISOString()],
    );
  }
  notifyTablesChanged(PATTERN_FEEDBACK);
}

/** The effect each similar finding last had in runs 1–8 weeks back (this week's own runs don't count). */
async function recentEffects(db: Db, now: Date): Promise<Map<string, number>> {
  const day = today(now);
  const rows = await db.all<{ similarity: string; effect: number }>(
    `SELECT f.similarity, f.effect FROM ${PATTERN_FINDINGS} f JOIN ${PATTERN_RUNS} r ON r.id = f.run_id
     WHERE substr(r.run_at, 1, 10) >= ? AND substr(r.run_at, 1, 10) <= ? ORDER BY r.id`,
    [addDays(day, -NOVELTY_DAYS), addDays(day, -SAME_WEEK_DAYS)],
  );
  return new Map(rows.map((r) => [r.similarity, r.effect]));
}

export function noveltyStatus(previousEffect: number | undefined, effect: number): FindingStatus {
  if (previousEffect === undefined) return 'new';
  const change = (Math.abs(effect) - Math.abs(previousEffect)) / Math.max(Math.abs(previousEffect), 1e-9);
  if (change >= NOTABLE_CHANGE) return 'stronger';
  if (change <= -NOTABLE_CHANGE / 1.5) return 'weaker';
  return 'repeat';
}

/**
 * Searches the last two years of every module's metrics, ranks with what was
 * shown before (novelty) and the votes, and stores the run. Yesterday is the
 * last day: today isn't finished.
 */
export async function runAndSave(db: Db, now: Date = new Date()): Promise<PatternRunSummary> {
  const to = addDays(today(now), -1);
  const from = addDays(to, -(DATA_DAYS - 1));
  const [catalog, previous, voteMap] = await Promise.all([loadMetricCatalog(db, from, to), recentEffects(db, now), votes(db)]);
  const features = buildFeatures(catalog, from, to);

  const statusOf = (t: TestResult) => noveltyStatus(previous.get(similarityKey(t)), t.effect);
  const run = await detectPatterns(features, {
    novelty: (t) => STATUS_WEIGHT[statusOf(t)],
    feedback: (t) => {
      const vote = voteMap.get(similarityKey(t));
      return vote ? VOTE_WEIGHT[vote] : 1;
    },
  });

  const statuses = run.findings.map(statusOf);
  const newCount = statuses.filter((s) => s !== 'repeat').length;
  let runId = 0;
  await db.transaction(async (tx) => {
    const result = await tx.run(
      `INSERT INTO ${PATTERN_RUNS} (run_at, data_from, data_to, tests, findings, new_findings, ms) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [now.toISOString(), from, to, run.tests.length, run.findings.length, newCount, run.ms],
    );
    runId = result.lastInsertRowId;
    for (const [i, f] of run.findings.entries()) {
      const area = features.defs.get(reportedMetric(f))?.area ?? features.defs.get(f.b)?.area ?? 'body';
      await tx.run(
        `INSERT INTO ${PATTERN_FINDINGS} (run_id, key, similarity, area, status, score, effect, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [runId, f.key, similarityKey(f), area, statuses[i] ?? 'new', f.score, f.effect, JSON.stringify(f)],
      );
    }
  });
  notifyTablesChanged(PATTERN_RUNS, PATTERN_FINDINGS);
  return { id: runId, runAt: now.toISOString(), dataFrom: from, dataTo: to, tests: run.tests.length, findings: run.findings.length, newFindings: newCount, ms: run.ms };
}
