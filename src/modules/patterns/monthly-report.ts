import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatInteger, formatSigned } from '@/core/i18n/format';
import type { ReportItem, ReportSection } from '@/core/reports/types';

import { loadCarbSignal } from './carb-overview';
import { carbSentence } from './carb-text';
import { carbConfidence } from './logic/carb-performance';
import { renderFinding } from './render';
import { metricDefs } from './repo';
import { patternText } from './strings';
import { PATTERN_FEEDBACK, PATTERN_FINDINGS, PATTERN_RUNS } from './tables';
import type { Finding } from './types';

const TOP = 5;
const t = patternText.report;

/** The month's discoveries: how many searches, what was new, the strongest ones as sentences, and carbs vs training. */
export async function patternsMonthlyReport(db: Db, from: IsoDate, to: IsoDate): Promise<ReportSection | null> {
  const runs = await db.first<{ n: number; found: number }>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(new_findings), 0) AS found FROM ${PATTERN_RUNS}
     WHERE substr(run_at, 1, 10) >= ? AND substr(run_at, 1, 10) <= ?`,
    [from, to],
  );
  const carbs = await loadCarbSignal(db, to);
  const carbItems: ReportItem[] = carbs?.ok
    ? [
        {
          label: patternText.carbs.title,
          value: `${formatSigned(carbs.signal.perfDiffPct, 1)}%`,
          detail: `${carbSentence(carbs.signal)} ${patternText.carbs.basis(carbs.signal.sessions, patternText.carbs.confidence[carbConfidence(carbs.signal.p)])}`,
        },
      ]
    : [];
  if (!runs || runs.n === 0) {
    if (carbItems.length === 0) return null;
    return { id: 'patterns', title: patternText.title, icon: 'lightbulb-on-outline', items: carbItems };
  }

  // Each similar finding once (its latest version), without the ones marked wrong.
  const rows = await db.all<{ payload: string; similarity: string; score: number }>(
    `SELECT f.payload, f.similarity, f.score FROM ${PATTERN_FINDINGS} f
     JOIN ${PATTERN_RUNS} r ON r.id = f.run_id
     LEFT JOIN ${PATTERN_FEEDBACK} v ON v.similarity = f.similarity
     WHERE substr(r.run_at, 1, 10) >= ? AND substr(r.run_at, 1, 10) <= ? AND (v.vote IS NULL OR v.vote != 'wrong')
     ORDER BY r.id DESC`,
    [from, to],
  );
  const latest = new Map<string, { finding: Finding; score: number }>();
  for (const r of rows) if (!latest.has(r.similarity)) latest.set(r.similarity, { finding: JSON.parse(r.payload) as Finding, score: r.score });

  const defs = metricDefs();
  const sentences = [...latest.values()]
    .sort((a, b) => b.score - a.score)
    .flatMap(({ finding }) => renderFinding(finding, defs)?.sentence ?? [])
    .slice(0, TOP);

  return {
    id: 'patterns',
    title: patternText.title,
    icon: 'lightbulb-on-outline',
    items: [
      { label: t.searches, value: formatInteger(runs.n) },
      { label: t.newFindings, value: formatInteger(runs.found), tone: runs.found > 0 ? 'success' : 'neutral' },
      { label: t.current, value: formatInteger(latest.size) },
      ...carbItems,
    ],
    lists: sentences.length > 0 ? [{ title: t.strongest, entries: sentences }] : [],
  };
}
