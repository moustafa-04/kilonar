import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatDecimal, formatInteger, formatShortDate, formatSigned } from '@/core/i18n/format';
import type { ReportSection } from '@/core/reports/types';

import { formatE1rm, formatTopSet, seriesLabel } from './format';
import { buildSessions, groupSeries, personalBest, progressCheck } from './logic/strength';
import { listSetRows } from './repo/gym-repo';
import { gymText } from './strings';

const t = gymText.report;
const TOP = 3;

/** The gym part of the monthly report: consistency, volume, records, best progress, plateaus. */
export async function gymMonthlyReport(db: Db, from: IsoDate, to: IsoDate): Promise<ReportSection | null> {
  // Four earlier weeks give each lift a reference for "improved by".
  const rows = (await listSetRows(db, { from: addDays(from, -28) })).filter((r) => r.date <= to);
  const month = rows.filter((r) => r.date >= from && r.setType !== 'warmup');
  if (month.length === 0) return null;

  const days = new Set(month.map((r) => r.date)).size;
  const weeks = (daysBetween(from, to) + 1) / 7;
  const tonnage = month.reduce((s, r) => s + (r.weightKg ?? 0) * (r.reps ?? 0), 0);

  const allSeries = groupSeries(buildSessions((await listSetRows(db)).filter((r) => r.date <= to)));
  const recent = groupSeries(buildSessions(rows));

  const records: string[] = [];
  const improved: { text: string; pct: number }[] = [];
  const plateaus: string[] = [];
  for (const [key, sessions] of allSeries) {
    const latest = sessions.at(-1);
    if (!latest) continue;
    const name = seriesLabel(latest);
    const best = personalBest(sessions);
    if (best && best.date >= from) records.push(`${name}: ${formatTopSet(best.weightKg, best.reps)} (${formatShortDate(best.date)})`);
    if (progressCheck(sessions, to).status === 'plateau') plateaus.push(name);

    const window = recent.get(key) ?? [];
    const before = window.filter((s) => s.date < from && s.bestE1rm !== null).map((s) => s.bestE1rm ?? 0);
    const during = window.filter((s) => s.date >= from && s.bestE1rm !== null).map((s) => s.bestE1rm ?? 0);
    if (before.length > 0 && during.length > 0) {
      const pct = (Math.max(...during) / Math.max(...before) - 1) * 100;
      if (pct > 0) improved.push({ text: `${name}: ${formatSigned(pct, 1)}% (${formatE1rm(Math.max(...during))})`, pct });
    }
  }

  return {
    id: 'gym',
    title: t.title,
    icon: 'dumbbell',
    items: [
      { label: t.days, value: formatInteger(days), detail: t.perWeek(formatDecimal(days / weeks, 1, 1)) },
      { label: t.sets, value: formatInteger(month.length) },
      { label: t.tonnage, value: `${formatInteger(tonnage)} ${gymText.kg}` },
      { label: t.records, value: formatInteger(records.length), tone: records.length > 0 ? 'success' : 'neutral' },
      { label: t.plateaus, value: formatInteger(plateaus.length), tone: plateaus.length > 0 ? 'warning' : 'neutral' },
    ],
    lists: [
      { title: t.topImproved, entries: improved.sort((a, b) => b.pct - a.pct).slice(0, TOP).map((i) => i.text) },
      { title: t.recordsList, entries: records.slice(0, TOP * 2) },
      { title: t.plateausList, entries: plateaus.slice(0, TOP * 2) },
    ].filter((l) => l.entries.length > 0),
  };
}
