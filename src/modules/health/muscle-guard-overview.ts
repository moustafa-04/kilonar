import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadLiftSessions } from '@/core/modules/active-modules';

import {
  cutStart,
  MUSCLE_GUARD,
  type MuscleGuard,
  muscleGuard,
  type StrengthChart,
  strengthChart,
  type StrengthSession,
  trackedSeries,
  unreliableStrengthDays,
} from './logic/muscle-guard';
import { programOn } from './logic/program';
import { listPrograms } from './repo/programs-repo';
import { listUnreliableDays } from './repo/unreliable-days-repo';
import { healthSettings } from './settings';
import { loadWeightOverview } from './weight-overview';

export interface StrengthOverview {
  phase: 'cut' | 'bulk' | 'other';
  /** The lifts followed, and every lift there is to pick from (those trained lately). */
  tracked: string[];
  available: { series: string; label: string }[];
  /** The lifts were picked by hand (else the main ones trained most). */
  picked: boolean;
  /** In a cut: is strength holding since it began? */
  guard: MuscleGuard | null;
  /** In a bulk: strength against weight. */
  chart: StrengthChart | null;
  /** Outside a cut: each tracked lift's last session. */
  latest: StrengthSession[];
}

const CHART_DAYS = MUSCLE_GUARD.chartWeeks * 7;

/** Lifts trained lately, the most recent first, then those picked that weren't. */
function availableSeries(sessions: readonly StrengthSession[], since: IsoDate, picked: readonly string[] | null): StrengthOverview['available'] {
  const last = new Map<string, StrengthSession>();
  for (const s of sessions) if (s.date >= since && (last.get(s.series)?.date ?? '') < s.date) last.set(s.series, s);
  const recent = [...last.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const labels = new Map(sessions.map((s) => [s.series, s.label]));
  return [...recent.map((s) => ({ series: s.series, label: s.label })), ...(picked ?? []).filter((p) => !last.has(p)).map((p) => ({ series: p, label: labels.get(p) ?? p }))];
}

/** The strength card: the guard in a cut, the chart in a bulk, the last sessions otherwise. */
export async function loadStrength(db: Db, date: IsoDate): Promise<StrengthOverview> {
  const [programs, settings, marks] = await Promise.all([listPrograms(db), healthSettings.load(db), listUnreliableDays(db)]);
  const program = programOn(programs, date);
  const start = cutStart(programs, program);
  const phase = start !== null ? 'cut' : program?.type === 'bulk' ? 'bulk' : 'other';
  const offerFrom = addDays(date, -MUSCLE_GUARD.offerDays);
  const chartFrom = program && program.startDate > addDays(date, -CHART_DAYS) ? program.startDate : addDays(date, -CHART_DAYS);
  // Enough history for the baseline before the cut, the chart's first averages, and the lifts to offer.
  const from = [offerFrom, addDays(chartFrom, -60), ...(start ? [addDays(start, -MUSCLE_GUARD.baselineFallbackDays)] : [])].sort()[0] ?? offerFrom;
  const sessions = (await loadLiftSessions(db, from, date)).map((s) => ({ date: s.date, series: s.series, label: s.label, main: s.main, e1rmKg: s.e1rm }));
  const unreliable = unreliableStrengthDays(marks);

  const available = availableSeries(sessions, offerFrom, settings.trackedLifts);
  const tracked = trackedSeries(sessions, offerFrom, settings.trackedLifts);
  const guard = start !== null ? muscleGuard(sessions, tracked, start, date, unreliable) : null;
  let chart: StrengthChart | null = null;
  if (phase === 'bulk') {
    const weights = (await loadWeightOverview(db, date)).trend.map((p) => ({ date: p.date, kg: p.trendKg }));
    chart = strengthChart(sessions, tracked, weights, chartFrom, date, unreliable);
  }
  const latest = tracked.flatMap((series) => {
    const last = sessions.filter((s) => s.series === series).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
    return last ? [last] : [];
  });
  return { phase, tracked, available, picked: settings.trackedLifts !== null, guard, chart, latest };
}

/** During a cut: is strength holding since it began? Null outside a cut. */
export async function loadMuscleGuard(db: Db, date: IsoDate): Promise<MuscleGuard | null> {
  return (await loadStrength(db, date)).guard;
}
