import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { ACTIVITY_DAY } from '../tables';

export interface ActivityDay {
  date: IsoDate;
  steps: number | null;
  sleepMin: number | null;
  sleepStart: string | null;
  sleepEnd: string | null;
  restingHr: number | null;
}

export async function getActivityDay(db: Db, date: IsoDate): Promise<ActivityDay | null> {
  const row = await db.first<{
    date: string;
    steps: number | null;
    sleep_min: number | null;
    sleep_start: string | null;
    sleep_end: string | null;
    resting_hr: number | null;
  }>(`SELECT date, steps, sleep_min, sleep_start, sleep_end, resting_hr FROM ${ACTIVITY_DAY} WHERE date = ?`, [date]);
  return row
    ? {
        date: row.date,
        steps: row.steps,
        sleepMin: row.sleep_min,
        sleepStart: row.sleep_start,
        sleepEnd: row.sleep_end,
        restingHr: row.resting_hr,
      }
    : null;
}
