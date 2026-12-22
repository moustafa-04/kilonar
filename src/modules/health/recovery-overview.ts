import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadTrainingSignals } from '@/core/modules/active-modules';
import type { DayReadiness } from '@/core/modules/types';

import { type SmartDeload, smartDeload } from './logic/readiness';
import { baselineFor, type DeloadCheck, deloadCheck, type RecoveryInput, type RecoveryScore, recoveryScore } from './logic/recovery';
import { type Sentinel, sentinel } from './logic/sentinel';
import { ACTIVITY_DAY } from './tables';

export interface RecoveryOverview {
  /** Something measures it: a night or a resting HR of the last week, or a score of the last 30 days. */
  measured: boolean;
  today: RecoveryScore;
  deload: DeloadCheck | null;
  /** Low recovery 4 days running with no strength progress in the last 2 sessions. */
  smartDeload: SmartDeload | null;
  /** The last 30 days, oldest first. */
  history: RecoveryScore[];
  /** Today's resting HR and sleep against the 14 days before: early signs of a tired nervous system. */
  sentinel: Sentinel;
}

/** Each date's sleep and resting HR against the 30 days before it (same baseline as the recovery score). */
export async function loadDayReadiness(db: Db, dates: readonly IsoDate[]): Promise<DayReadiness[]> {
  const sorted = [...new Set(dates)].sort();
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return [];
  const rows = await db.all<{ date: string; sleep_min: number | null; resting_hr: number | null }>(
    `SELECT date, sleep_min, resting_hr FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`,
    [addDays(first, -30), last],
  );
  const days: RecoveryInput[] = rows.map((r) => ({ date: r.date, sleepMin: r.sleep_min, restingHr: r.resting_hr, perf: null }));
  return sorted.flatMap((date) => {
    const day = days.find((d) => d.date === date);
    if (!day || (day.sleepMin === null && day.restingHr === null)) return [];
    const base = baselineFor(days, addDays(date, -30), addDays(date, -1));
    return [
      {
        date,
        sleepMin: day.sleepMin,
        sleepDeltaMin: day.sleepMin !== null && base.sleepMin !== null ? day.sleepMin - base.sleepMin : null,
        restingHr: day.restingHr,
        rhrDelta: day.restingHr !== null && base.restingHr !== null ? day.restingHr - base.restingHr : null,
      },
    ];
  });
}

const HISTORY_DAYS = 30;
/** 30 days of history, each needing ~37 days of baseline before it. */
const LOAD_DAYS = HISTORY_DAYS + 37;

export async function loadRecovery(db: Db, date: IsoDate): Promise<RecoveryOverview> {
  const from = addDays(date, -LOAD_DAYS);
  const [activity, signals] = await Promise.all([
    db.all<{ date: string; sleep_min: number | null; resting_hr: number | null }>(
      `SELECT date, sleep_min, resting_hr FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`,
      [from, date],
    ),
    loadTrainingSignals(db, from, date),
  ]);

  const byDate = new Map<IsoDate, RecoveryInput>();
  const day = (d: IsoDate) => {
    const entry = byDate.get(d) ?? { date: d, sleepMin: null, restingHr: null, perf: null };
    byDate.set(d, entry);
    return entry;
  };
  for (const a of activity) Object.assign(day(a.date), { sleepMin: a.sleep_min, restingHr: a.resting_hr });
  for (const s of signals) day(s.date).perf = s.index;
  const days = [...byDate.values()];

  const history: RecoveryScore[] = [];
  for (let d = addDays(date, -(HISTORY_DAYS - 1)); d <= date; d = addDays(d, 1)) history.push(recoveryScore(days, d));

  const weekAgo = addDays(date, -7);
  return {
    measured:
      history.some((h) => h.score !== null) || activity.some((a) => a.date > weekAgo && (a.sleep_min !== null || a.resting_hr !== null)),
    today: history.at(-1) ?? recoveryScore(days, date),
    deload: deloadCheck(days, date),
    smartDeload: smartDeload(history, signals, date),
    history,
    sentinel: sentinel(
      activity.map((a) => ({ date: a.date, restingHr: a.resting_hr, sleepMin: a.sleep_min })),
      date,
    ),
  };
}
