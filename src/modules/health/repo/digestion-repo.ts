import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { DIGESTION_RULES } from '../logic/rules';
import { bowelStateOf } from '../logic/bathroom';
import { DAILY_LOG, DIGESTION_LOG, DIGESTION_SUPPLEMENTS, MEASUREMENTS } from '../tables';
import {
  type BowelState,
  type Consistency,
  DIGESTION_TAGS,
  type DigestionDay,
  type DigestionTag,
  type VisitTime,
} from '../types';

interface DigestionRow {
  date: string;
  bloat: number | null;
  bowel: number | null;
  visit: VisitTime | null;
  consistency: Consistency | null;
  complete: number | null;
  tags: string;
  other_text: string | null;
}

const COLUMNS = 'date, bloat, bowel, visit, consistency, complete, tags, other_text';

const flag = (value: number | null): boolean | null => (value === null ? null : value === 1);

const isTag = (value: string): value is DigestionTag => (DIGESTION_TAGS as readonly string[]).includes(value);

/** A day with nothing entered yet. */
export const emptyDigestionDay = (date: IsoDate): DigestionDay => ({
  date,
  bloat: null,
  bowel: null,
  visit: null,
  consistency: null,
  complete: null,
  tags: [],
  otherText: null,
  supplements: {},
});

function toDay(date: IsoDate, row: DigestionRow | undefined, supplements: Record<string, number>): DigestionDay {
  if (!row) return { ...emptyDigestionDay(date), supplements };
  return {
    date,
    bloat: row.bloat,
    bowel: flag(row.bowel),
    visit: row.visit,
    consistency: row.consistency,
    complete: flag(row.complete),
    tags: row.tags.split(',').filter(isTag),
    otherText: row.other_text,
    supplements,
  };
}

/** Every day with something entered (an entry, a supplement, or both), oldest first. */
export async function listDigestion(db: Db): Promise<DigestionDay[]> {
  const [rows, doses] = await Promise.all([
    db.all<DigestionRow>(`SELECT ${COLUMNS} FROM ${DIGESTION_LOG}`),
    db.all<{ date: string; name: string; count: number }>(`SELECT date, name, count FROM ${DIGESTION_SUPPLEMENTS}`),
  ]);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const supplements = new Map<IsoDate, Record<string, number>>();
  for (const d of doses) supplements.set(d.date, { ...(supplements.get(d.date) ?? {}), [d.name]: d.count });
  const dates = [...new Set([...byDate.keys(), ...supplements.keys()])].sort();
  return dates.map((date) => toDay(date, byDate.get(date), supplements.get(date) ?? {}));
}

/** The day as entered, or an empty one. */
export async function getDigestionDay(db: Db, date: IsoDate): Promise<DigestionDay> {
  const [row, doses] = await Promise.all([
    db.first<DigestionRow>(`SELECT ${COLUMNS} FROM ${DIGESTION_LOG} WHERE date = ?`, [date]),
    db.all<{ name: string; count: number }>(`SELECT name, count FROM ${DIGESTION_SUPPLEMENTS} WHERE date = ?`, [date]),
  ]);
  return toDay(date, row ?? undefined, Object.fromEntries(doses.map((d) => [d.name, d.count])));
}

/** What the day's log says about its weight and waist: taken before or after the bathroom. */
export async function bowelStateFor(db: Db, date: IsoDate): Promise<BowelState | null> {
  const row = await db.first<DigestionRow>(`SELECT ${COLUMNS} FROM ${DIGESTION_LOG} WHERE date = ?`, [date]);
  return row ? bowelStateOf({ bowel: flag(row.bowel), visit: row.visit }) : null;
}

/**
 * Saves the day's entry and supplements; a day with nothing left in it is
 * removed. The day's weight and waist follow the answer, unless one was set
 * by hand to something else.
 */
export async function saveDigestionDay(db: Db, day: DigestionDay, now: Date = new Date()): Promise<void> {
  const bloat = day.bloat !== null && Number.isInteger(day.bloat) && day.bloat >= 0 && day.bloat <= 5 ? day.bloat : null;
  const { bowel } = day;
  const visit = bowel ? day.visit : null;
  const consistency = bowel ? day.consistency : null;
  const complete = bowel ? day.complete : null;
  const tags = DIGESTION_TAGS.filter((t) => day.tags.includes(t));
  // The words only go with "other".
  const otherText = tags.includes('other') ? day.otherText?.trim() || null : null;
  const state = bowelStateOf({ bowel, visit });
  const stateChanged = await db.transaction(async (tx) => {
    const before = await bowelStateFor(tx, day.date);
    if (bloat === null && bowel === null && tags.length === 0) {
      await tx.run(`DELETE FROM ${DIGESTION_LOG} WHERE date = ?`, [day.date]);
    } else {
      await tx.run(
        `INSERT INTO ${DIGESTION_LOG} (date, bloat, bowel, visit, consistency, complete, tags, other_text, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(date) DO UPDATE SET
           bloat = excluded.bloat, bowel = excluded.bowel, visit = excluded.visit,
           consistency = excluded.consistency, complete = excluded.complete,
           tags = excluded.tags, other_text = excluded.other_text, updated_at = excluded.updated_at`,
        [
          day.date,
          bloat,
          bowel === null ? null : Number(bowel),
          visit,
          consistency,
          complete === null ? null : Number(complete),
          tags.join(','),
          otherText,
          now.toISOString(),
        ],
      );
    }
    await tx.run(`DELETE FROM ${DIGESTION_SUPPLEMENTS} WHERE date = ?`, [day.date]);
    for (const [name, count] of Object.entries(day.supplements)) {
      const n = Math.min(DIGESTION_RULES.maxSupplementCount, Math.round(count));
      if (name.trim() === '' || !(n > 0)) continue;
      await tx.run(`INSERT INTO ${DIGESTION_SUPPLEMENTS} (date, name, count) VALUES (?, ?, ?)`, [day.date, name.trim(), n]);
    }
    if (state === before) return false;
    await tx.run(
      `UPDATE ${DAILY_LOG} SET bowel_state = ? WHERE date = ? AND weight_kg IS NOT NULL AND (bowel_state IS NULL OR bowel_state IS ?)`,
      [state, day.date, before],
    );
    await tx.run(
      `UPDATE ${MEASUREMENTS} SET bowel_state = ? WHERE date = ? AND waist_cm IS NOT NULL AND (bowel_state IS NULL OR bowel_state IS ?)`,
      [state, day.date, before],
    );
    return true;
  });
  notifyTablesChanged(DIGESTION_LOG, DIGESTION_SUPPLEMENTS, ...(stateChanged ? [DAILY_LOG, MEASUREMENTS] : []));
}
