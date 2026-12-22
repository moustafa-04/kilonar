import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatInteger, formatShortDate, formatSigned, listText } from '@/core/i18n/format';
import type { WeeklyItem } from '@/core/reports/types';

import { exerciseLabel } from './catalog';
import { dailyPerformance } from './logic/performance';
import { buildSessions, groupSeries, isRecord, personalBest, type Session } from './logic/strength';
import { listSetRows, loadKnownThrough } from './repo/gym-repo';
import { gymText } from './strings';

const t = gymText.weekly;
const MAX_NAMED = 3;

/** The share of recent best, over a week's main lifts; null without any. */
function formOf(sessions: readonly Session[], from: IsoDate, to: IsoDate): number | null {
  const days = dailyPerformance(sessions, from, to);
  const samples = days.reduce((s, d) => s + d.samples, 0);
  return samples > 0 ? days.reduce((s, d) => s + d.index * d.samples, 0) / samples : null;
}

/** The training lines of the weekly review, as far as the log reaches: workouts, new records, and form against the week before. */
export async function gymWeeklyReview(db: Db, from: IsoDate, to: IsoDate): Promise<WeeklyItem[]> {
  const [rows, known] = await Promise.all([listSetRows(db), loadKnownThrough(db, to)]);
  if (rows.length === 0) return [];
  const sessions = buildSessions(rows.filter((r) => r.date <= to));
  const days = new Set(sessions.filter((s) => s.date >= from).map((s) => s.date)).size;

  const records: string[] = [];
  for (const series of groupSeries(sessions).values()) {
    const best = personalBest(series);
    if (!best || best.date < from) continue;
    // A record needs some history behind it, or every early session would be one.
    if (!isRecord(series, best)) continue;
    const name = series[0]?.exercise;
    if (name && !records.includes(name)) records.push(name);
  }

  // Days after the last import aren't known yet: say so rather than report a quiet week. The last day itself may still be running.
  const partial = known !== null && known < addDays(to, -1) ? ` (${t.until(formatShortDate(known))})` : '';
  const items: WeeklyItem[] = [
    {
      order: 20,
      label: t.label,
      value: `${t.summary(days, records.length)}${partial}`,
      detail: records.length > 0 ? listText(records.slice(0, MAX_NAMED).map(exerciseLabel)) : undefined,
      tone: records.length > 0 ? 'success' : 'neutral',
    },
  ];

  const lastFrom = addDays(from, -7);
  const lastTo = addDays(from, -1);
  const form = formOf(sessions, from, to);
  if (form !== null) {
    const lastForm = formOf(sessions, lastFrom, lastTo);
    const tonnage = (a: IsoDate, b: IsoDate) => sessions.filter((s) => s.date >= a && s.date <= b).reduce((sum, s) => sum + s.tonnageKg, 0);
    const lastVolume = tonnage(lastFrom, lastTo);
    items.push({
      order: 21,
      label: t.form,
      value: `${formatInteger(form * 100)}%`,
      detail: t.formDetail(
        lastForm === null ? null : `${formatInteger(lastForm * 100)}%`,
        lastVolume > 0 ? `${formatSigned((tonnage(from, to) / lastVolume - 1) * 100)}%` : null,
      ),
      quiet: true,
    });
  }
  return items;
}
