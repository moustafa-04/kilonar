import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { MEASUREMENTS } from '../tables';
import { type BowelState, MEASUREMENT_FIELDS, type Measurement, type WaistState } from '../types';

import { bowelStateFor } from './digestion-repo';

export const MEASUREMENT_MIN_CM = 10;
export const MEASUREMENT_MAX_CM = 200;

export function isValidMeasurementCm(cm: number): boolean {
  return Number.isFinite(cm) && cm >= MEASUREMENT_MIN_CM && cm <= MEASUREMENT_MAX_CM;
}

interface MeasurementRow {
  date: string;
  waist_cm: number | null;
  neck_cm: number | null;
  hip_cm: number | null;
  chest_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  calf_cm: number | null;
  waist_state: WaistState | null;
  bowel_state: BowelState | null;
}

const SELECT = `SELECT date, waist_cm, neck_cm, hip_cm, chest_cm, arm_cm, thigh_cm, calf_cm, waist_state, bowel_state FROM ${MEASUREMENTS}`;

function toMeasurement(row: MeasurementRow): Measurement {
  return {
    date: row.date,
    waistCm: row.waist_cm,
    neckCm: row.neck_cm,
    hipCm: row.hip_cm,
    chestCm: row.chest_cm,
    armCm: row.arm_cm,
    thighCm: row.thigh_cm,
    calfCm: row.calf_cm,
    waistState: row.waist_state,
    bowelState: row.bowel_state,
  };
}

/** All measurement days, oldest first. */
export async function listMeasurements(db: Db): Promise<Measurement[]> {
  return (await db.all<MeasurementRow>(`${SELECT} ORDER BY date`)).map(toMeasurement);
}

export async function getMeasurement(db: Db, date: IsoDate): Promise<Measurement | null> {
  const row = await db.first<MeasurementRow>(`${SELECT} WHERE date = ?`, [date]);
  return row ? toMeasurement(row) : null;
}

/** Saves the whole day: fields left empty are stored as empty. Before or after the bathroom comes from the day's log unless given. */
export async function saveMeasurement(db: Db, measurement: Measurement, now: Date = new Date()): Promise<void> {
  const values = MEASUREMENT_FIELDS.map((field) => measurement[field] ?? null);
  if (values.every((v) => v === null)) throw new Error('A measurement needs at least one value');
  if (values.some((v) => v !== null && !isValidMeasurementCm(v))) throw new Error('Measurement out of range');

  const m = measurement;
  // A belly state without a waist means nothing.
  const waistState = m.waistCm === null ? null : (m.waistState ?? null);
  const bowelState = m.waistCm === null ? null : m.bowelState === undefined ? await bowelStateFor(db, m.date) : m.bowelState;
  await db.run(
    `INSERT INTO ${MEASUREMENTS} (date, waist_cm, neck_cm, hip_cm, chest_cm, arm_cm, thigh_cm, calf_cm, waist_state, bowel_state, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET
       waist_cm = excluded.waist_cm, neck_cm = excluded.neck_cm, hip_cm = excluded.hip_cm, chest_cm = excluded.chest_cm,
       arm_cm = excluded.arm_cm, thigh_cm = excluded.thigh_cm, calf_cm = excluded.calf_cm,
       waist_state = excluded.waist_state, bowel_state = excluded.bowel_state, updated_at = excluded.updated_at`,
    [m.date, m.waistCm, m.neckCm, m.hipCm ?? null, m.chestCm, m.armCm, m.thighCm, m.calfCm, waistState, bowelState, now.toISOString()],
  );
  notifyTablesChanged(MEASUREMENTS);
}

/** Marks the day's waist measurement relaxed or bloated (bloated ones stay out of the fat limit). */
export async function setWaistState(db: Db, date: IsoDate, state: 'relaxed' | 'bloated'): Promise<void> {
  await db.run(`UPDATE ${MEASUREMENTS} SET waist_state = ? WHERE date = ? AND waist_cm IS NOT NULL`, [state, date]);
  notifyTablesChanged(MEASUREMENTS);
}

export async function deleteMeasurement(db: Db, date: IsoDate): Promise<void> {
  await db.run(`DELETE FROM ${MEASUREMENTS} WHERE date = ?`, [date]);
  notifyTablesChanged(MEASUREMENTS);
}
