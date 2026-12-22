import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { UNRELIABLE_DAYS } from '../tables';
import { UNRELIABLE_REASONS, type UnreliableReason } from '../types';

const isReason = (value: string): value is UnreliableReason => (UNRELIABLE_REASONS as readonly string[]).includes(value);
const parse = (reasons: string): UnreliableReason[] => reasons.split(',').filter(isReason);

/** Every day marked unreliable, with its reasons. */
export async function listUnreliableDays(db: Db): Promise<Map<IsoDate, UnreliableReason[]>> {
  const rows = await db.all<{ date: string; reasons: string }>(`SELECT date, reasons FROM ${UNRELIABLE_DAYS}`);
  return new Map(rows.map((r) => [r.date, parse(r.reasons)]));
}

/** The day's reasons; empty when it's a normal day. */
export async function getUnreliableDay(db: Db, date: IsoDate): Promise<UnreliableReason[]> {
  const row = await db.first<{ reasons: string }>(`SELECT reasons FROM ${UNRELIABLE_DAYS} WHERE date = ?`, [date]);
  return row ? parse(row.reasons) : [];
}

/** Marks the day with these reasons; none clears the mark. */
export async function saveUnreliableDay(db: Db, date: IsoDate, reasons: readonly UnreliableReason[], now: Date = new Date()): Promise<void> {
  const kept = UNRELIABLE_REASONS.filter((r) => reasons.includes(r));
  if (kept.length === 0) {
    await db.run(`DELETE FROM ${UNRELIABLE_DAYS} WHERE date = ?`, [date]);
  } else {
    await db.run(
      `INSERT INTO ${UNRELIABLE_DAYS} (date, reasons, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET reasons = excluded.reasons, updated_at = excluded.updated_at`,
      [date, kept.join(','), now.toISOString()],
    );
  }
  notifyTablesChanged(UNRELIABLE_DAYS);
}
