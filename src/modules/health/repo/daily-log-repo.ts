import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { DAILY_KNOWN, DAILY_LOG } from '../tables';
import type { BowelState, WeighIn } from '../types';

import { bowelStateFor } from './digestion-repo';

export const WEIGHT_MIN_KG = 20;
export const WEIGHT_MAX_KG = 300;

export function isValidWeight(kg: number): boolean {
  return Number.isFinite(kg) && kg >= WEIGHT_MIN_KG && kg <= WEIGHT_MAX_KG;
}

/** Every logged weight, oldest first. */
export async function listWeighIns(db: Db): Promise<WeighIn[]> {
  const rows = await db.all<{ date: string; weight_kg: number }>(
    `SELECT date, weight_kg FROM ${DAILY_LOG} WHERE weight_kg IS NOT NULL ORDER BY date`,
  );
  return rows.map((r) => ({ date: r.date, weightKg: r.weight_kg }));
}

/** The day of the first weight ever logged. */
export async function firstWeighInDate(db: Db): Promise<IsoDate | null> {
  const row = await db.first<{ date: IsoDate | null }>(`SELECT MIN(date) AS date FROM ${DAILY_LOG} WHERE weight_kg IS NOT NULL`);
  return row?.date ?? null;
}

/** The most recent weigh-in on or before `date`. */
export async function latestWeightOnOrBefore(db: Db, date: IsoDate): Promise<number | null> {
  const row = await db.first<{ weight_kg: number }>(
    `SELECT weight_kg FROM ${DAILY_LOG} WHERE weight_kg IS NOT NULL AND date <= ? ORDER BY date DESC LIMIT 1`,
    [date],
  );
  return row?.weight_kg ?? null;
}

/** Logged calories by date. Days without calories, or with food left out of them, are absent, never 0. */
export async function listDailyKcal(db: Db): Promise<Map<IsoDate, number>> {
  const rows = await db.all<{ date: string; kcal: number }>(
    `SELECT date, kcal FROM ${DAILY_KNOWN} WHERE kcal IS NOT NULL ORDER BY date`,
  );
  return new Map(rows.map((r) => [r.date, r.kcal]));
}

/** Whether the day's weight was taken before or after the bathroom; null is unknown. The weight itself never changes for it. */
export async function weightBowelState(db: Db, date: IsoDate): Promise<BowelState | null> {
  const row = await db.first<{ bowel_state: BowelState | null }>(
    `SELECT bowel_state FROM ${DAILY_LOG} WHERE date = ? AND weight_kg IS NOT NULL`,
    [date],
  );
  return row?.bowel_state ?? null;
}

/** Sets the day's weight, keeping its calories and note; before or after the bathroom comes from the day's log. */
export async function saveWeight(db: Db, date: IsoDate, weightKg: number, now: Date = new Date()): Promise<void> {
  if (!isValidWeight(weightKg)) throw new Error(`Weight ${weightKg} kg is out of range`);
  await db.run(
    `INSERT INTO ${DAILY_LOG} (date, weight_kg, bowel_state, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET weight_kg = excluded.weight_kg,
       bowel_state = COALESCE(bowel_state, excluded.bowel_state), updated_at = excluded.updated_at`,
    [date, weightKg, await bowelStateFor(db, date), now.toISOString()],
  );
  notifyTablesChanged(DAILY_LOG);
}
