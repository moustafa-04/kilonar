import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadTrainingSignals } from '@/core/modules/active-modules';

import { type RecoveryInput, recoveryScore } from './logic/recovery';
import {
  minutesAfter18,
  monthRegularity,
  type NightTimes,
  type RegularityRecovery,
  recoveryByRegularity,
  type WeekRegularity,
  weekRegularity,
} from './logic/sleep-regularity';
import { ACTIVITY_DAY } from './tables';

export interface SleepRegularityOverview {
  week: WeekRegularity | null;
  /** The score of the 7 nights before, for the change. */
  previousScore: number | null;
  recovery: RegularityRecovery | null;
}

/** 60 nights for the recovery link, 14 before each for its usual bedtime, ~37 for recovery's own baseline. */
const LOAD_DAYS = 60 + 14 + 37;

/** The month's sleep regularity, for its report. */
export async function loadMonthRegularity(db: Db, from: IsoDate, to: IsoDate): Promise<{ score: number; weeks: number } | null> {
  const rows = await db.all<{ date: string; sleep_start: string | null; sleep_end: string | null }>(
    `SELECT date, sleep_start, sleep_end FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`,
    [from, to],
  );
  const nights = rows.flatMap((r) =>
    r.sleep_start && r.sleep_end
      ? [{ date: r.date, bedMin: minutesAfter18(r.sleep_start), wakeMin: minutesAfter18(r.sleep_end) }]
      : [],
  );
  return monthRegularity(nights, from, to);
}

export async function loadSleepRegularity(db: Db, date: IsoDate): Promise<SleepRegularityOverview> {
  const from = addDays(date, -LOAD_DAYS);
  const [rows, signals] = await Promise.all([
    db.all<{ date: string; sleep_min: number | null; sleep_start: string | null; sleep_end: string | null; resting_hr: number | null }>(
      `SELECT date, sleep_min, sleep_start, sleep_end, resting_hr FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ? ORDER BY date`,
      [from, date],
    ),
    loadTrainingSignals(db, from, date),
  ]);

  const nights: NightTimes[] = rows.flatMap((r) =>
    r.sleep_start && r.sleep_end
      ? [{ date: r.date, bedMin: minutesAfter18(r.sleep_start), wakeMin: minutesAfter18(r.sleep_end) }]
      : [],
  );

  const perf = new Map(signals.map((s) => [s.date, s.index]));
  const inputs: RecoveryInput[] = rows.map((r) => ({
    date: r.date,
    sleepMin: r.sleep_min,
    restingHr: r.resting_hr,
    perf: perf.get(r.date) ?? null,
  }));
  const recovery = new Map<IsoDate, number>();
  for (const n of nights) {
    if (n.date < addDays(date, -60)) continue;
    const score = recoveryScore(inputs, n.date).score;
    if (score !== null) recovery.set(n.date, score);
  }

  return {
    week: weekRegularity(nights, date),
    previousScore: weekRegularity(nights, addDays(date, -7))?.score ?? null,
    recovery: recoveryByRegularity(nights, recovery, date),
  };
}
