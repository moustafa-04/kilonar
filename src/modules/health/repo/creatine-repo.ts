import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import type { CreatineTrial } from '../logic/creatine';
import type { TdeeSource } from '../logic/surplus';
import { CREATINE_DOSES, CREATINE_TRIALS } from '../tables';

interface TrialRow {
  id: number;
  start_date: string;
  end_date: string | null;
  baseline_tdee: number | null;
  baseline_source: TdeeSource | null;
}

/** All trials, oldest first. */
export async function listCreatineTrials(db: Db): Promise<CreatineTrial[]> {
  const rows = await db.all<TrialRow>(
    `SELECT id, start_date, end_date, baseline_tdee, baseline_source FROM ${CREATINE_TRIALS} ORDER BY start_date, id`,
  );
  return rows.map((r) => ({
    id: r.id,
    startDate: r.start_date,
    endDate: r.end_date,
    baselineTdee: r.baseline_tdee,
    baselineSource: r.baseline_source,
  }));
}

export async function insertCreatineTrial(
  db: Db,
  trial: { startDate: IsoDate; baselineTdee: number | null; baselineSource: TdeeSource | null },
  now: Date = new Date(),
): Promise<void> {
  await db.run(
    `INSERT INTO ${CREATINE_TRIALS} (start_date, baseline_tdee, baseline_source, created_at) VALUES (?, ?, ?, ?)`,
    [trial.startDate, trial.baselineTdee, trial.baselineSource, now.toISOString()],
  );
  notifyTablesChanged(CREATINE_TRIALS);
}

/** Ends a running trial; one with no dose yet was a mistaken start, and leaves no trace. */
export async function endCreatineTrial(db: Db, trial: CreatineTrial, date: IsoDate): Promise<void> {
  const taken = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${CREATINE_DOSES} WHERE date >= ?`, [trial.startDate]);
  if ((taken?.n ?? 0) === 0) {
    await db.run(`DELETE FROM ${CREATINE_TRIALS} WHERE id = ?`, [trial.id]);
  } else {
    await db.run(`UPDATE ${CREATINE_TRIALS} SET end_date = ? WHERE id = ?`, [date, trial.id]);
  }
  notifyTablesChanged(CREATINE_TRIALS);
}

export async function listCreatineDoses(db: Db): Promise<Set<IsoDate>> {
  const rows = await db.all<{ date: string }>(`SELECT date FROM ${CREATINE_DOSES}`);
  return new Set(rows.map((r) => r.date));
}

export async function setCreatineDose(db: Db, date: IsoDate, taken: boolean, now: Date = new Date()): Promise<void> {
  if (taken) {
    await db.run(`INSERT OR REPLACE INTO ${CREATINE_DOSES} (date, logged_at) VALUES (?, ?)`, [date, now.toISOString()]);
  } else {
    await db.run(`DELETE FROM ${CREATINE_DOSES} WHERE date = ?`, [date]);
  }
  notifyTablesChanged(CREATINE_DOSES);
}
