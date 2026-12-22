import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { RAMADAN_WATER } from '../tables';

/** Water counted on the night after fasting day `night`, in ml; 0 when nothing yet. */
export async function getRamadanWater(db: Db, night: IsoDate): Promise<number> {
  const row = await db.first<{ ml: number }>(`SELECT ml FROM ${RAMADAN_WATER} WHERE night = ?`, [night]);
  return row?.ml ?? 0;
}

/** Adds (or with a negative amount takes back) water on that night, never below zero; returns the new total. */
export async function addRamadanWater(db: Db, night: IsoDate, deltaMl: number): Promise<number> {
  const ml = Math.max(0, (await getRamadanWater(db, night)) + Math.round(deltaMl));
  if (ml === 0) await db.run(`DELETE FROM ${RAMADAN_WATER} WHERE night = ?`, [night]);
  else {
    await db.run(`INSERT INTO ${RAMADAN_WATER} (night, ml) VALUES (?, ?) ON CONFLICT(night) DO UPDATE SET ml = excluded.ml`, [night, ml]);
  }
  notifyTablesChanged(RAMADAN_WATER);
  return ml;
}
