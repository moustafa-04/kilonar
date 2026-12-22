import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import {
  DIGESTION_RULES,
  type FoodLink,
  foodLinks,
  type SupplementTrial,
  supplementTrials,
  type TagEffects,
  tagEffects,
} from './logic/digestion';
import { type BathroomStats, bathroomStats } from './logic/bathroom';
import { getDigestionDay, listDigestion } from './repo/digestion-repo';
import { getMeasurement } from './repo/measurements-repo';
import { getUnreliableDay } from './repo/unreliable-days-repo';
import { healthSettings } from './settings';
import { DAILY_LOG, FOOD_ENTRIES } from './tables';
import type { BowelState, DigestionDay } from './types';

export interface DigestionOverview {
  date: IsoDate;
  /** The chosen day as entered (empty when nothing is). */
  day: DigestionDay;
  /** Supplements to count on the card: the saved list, then any other taken that day. */
  supplements: string[];
  tags: TagEffects;
  foods: FoodLink[];
  /** Each supplement against the days before it. */
  trials: SupplementTrial[];
}

/** The day's entry and what the log says so far: kinds of food, foods and supplements against bloating. */
export async function loadDigestion(db: Db, date: IsoDate): Promise<DigestionOverview> {
  // The day before the window too: a food counts for the next day.
  const foodFrom = addDays(date, -DIGESTION_RULES.windowDays);
  const [days, day, foods, settings] = await Promise.all([
    listDigestion(db),
    getDigestionDay(db, date),
    db.all<{ date: string; name: string }>(
      `SELECT date, name FROM ${FOOD_ENTRIES} WHERE date >= ? AND date <= ? AND name IS NOT NULL`,
      [foodFrom, date],
    ),
    healthSettings.load(db),
  ]);
  const foodsByDate = new Map<IsoDate, string[]>();
  for (const f of foods) foodsByDate.set(f.date, [...(foodsByDate.get(f.date) ?? []), f.name]);
  const upTo = days.filter((d) => d.date <= date);

  return {
    date,
    day,
    supplements: [...new Set([...settings.digestionSupplements, ...Object.keys(day.supplements)])],
    tags: tagEffects(upTo, date),
    foods: foodLinks(upTo, foodsByDate, date),
    trials: supplementTrials(upTo, date),
  };
}

export interface BathroomOverview {
  date: IsoDate;
  day: DigestionDay;
  /** The day's weight and waist, and what each was taken before or after; null without one. */
  weight: { kg: number; state: BowelState | null } | null;
  /** The day's waist measurement: what a high bloat score may make doubtful. */
  waist: { cm: number; bloated: boolean } | null;
  /** The day is already marked bloated for the scale and the tape. */
  unreliable: boolean;
  /** The 30 days up to `today`, whichever day is being edited. */
  stats: BathroomStats;
}

/** The chosen day's bathroom log, and the last 30 days' numbers. */
export async function loadBathroom(db: Db, date: IsoDate, today: IsoDate): Promise<BathroomOverview> {
  const [days, day, weight, measurement, unreliable] = await Promise.all([
    listDigestion(db),
    getDigestionDay(db, date),
    db.first<{ kg: number; state: BowelState | null }>(
      `SELECT weight_kg AS kg, bowel_state AS state FROM ${DAILY_LOG} WHERE date = ? AND weight_kg IS NOT NULL`,
      [date],
    ),
    getMeasurement(db, date),
    getUnreliableDay(db, date),
  ]);
  return {
    date,
    day,
    weight,
    waist: measurement?.waistCm != null ? { cm: measurement.waistCm, bloated: measurement.waistState === 'bloated' } : null,
    unreliable: unreliable.includes('bloated'),
    stats: bathroomStats(days, today),
  };
}
