import { addDays, type IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import { PROGRAMS } from '../tables';
import type { Program, ProgramType } from '../types';

import { isValidWeight } from './daily-log-repo';

interface ProgramRow {
  id: number;
  name: string;
  type: ProgramType;
  start_date: string;
  start_weight_kg: number;
  rate_min_pct: number;
  rate_max_pct: number;
  end_date: string | null;
  goal_weight_kg: number | null;
  goal_bf_pct: number | null;
  planned_weeks: number | null;
  notes: string | null;
}

function toProgram(row: ProgramRow): Program {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    startDate: row.start_date,
    startWeightKg: row.start_weight_kg,
    rateMinPct: row.rate_min_pct,
    rateMaxPct: row.rate_max_pct,
    endDate: row.end_date,
    goalWeightKg: row.goal_weight_kg,
    goalBfPct: row.goal_bf_pct,
    plannedWeeks: row.planned_weeks,
    notes: row.notes,
  };
}

/** All programs, oldest first. */
export async function listPrograms(db: Db): Promise<Program[]> {
  const rows = await db.all<ProgramRow>(`SELECT * FROM ${PROGRAMS} ORDER BY start_date, id`);
  return rows.map(toProgram);
}

/** The running program (no end date), newest first if there are several. */
export async function getCurrentProgram(db: Db): Promise<Program | null> {
  const row = await db.first<ProgramRow>(
    `SELECT * FROM ${PROGRAMS} WHERE end_date IS NULL ORDER BY start_date DESC, id DESC LIMIT 1`,
  );
  return row ? toProgram(row) : null;
}

export type ProgramInput = Omit<Program, 'id' | 'endDate'>;

export type ProgramError = 'name' | 'startWeight' | 'rate' | 'plannedWeeks' | 'goalWeight' | 'goalSide' | 'goalBf';

/** A goal weight on the side the program moves to: under the start while losing, over it while gaining. */
const goalAhead = (p: Pick<Program, 'type' | 'startWeightKg' | 'goalWeightKg'>) =>
  p.goalWeightKg === null || p.type === 'maintain' || (p.type === 'cut' ? p.goalWeightKg < p.startWeightKg : p.goalWeightKg > p.startWeightKg);

/** Why the program can't be saved, or null if it can. */
export function validateProgram(p: ProgramInput): ProgramError | null {
  if (p.name.trim() === '') return 'name';
  if (!isValidWeight(p.startWeightKg)) return 'startWeight';
  if (p.rateMinPct > p.rateMaxPct || Math.abs(p.rateMinPct) > 2 || Math.abs(p.rateMaxPct) > 2) return 'rate';
  if (p.plannedWeeks !== null && !(Number.isInteger(p.plannedWeeks) && p.plannedWeeks >= 1 && p.plannedWeeks <= 104)) {
    return 'plannedWeeks';
  }
  if (p.goalWeightKg !== null && !isValidWeight(p.goalWeightKg)) return 'goalWeight';
  if (!goalAhead(p)) return 'goalSide';
  if (p.goalBfPct !== null && !(p.goalBfPct >= 3 && p.goalBfPct <= 50)) return 'goalBf';
  return null;
}

const FIELDS = `name = ?, type = ?, start_date = ?, start_weight_kg = ?, rate_min_pct = ?, rate_max_pct = ?,
  planned_weeks = ?, goal_weight_kg = ?, goal_bf_pct = ?, notes = ?`;

function values(p: ProgramInput) {
  return [
    p.name.trim(),
    p.type,
    p.startDate,
    p.startWeightKg,
    p.rateMinPct,
    p.rateMaxPct,
    p.plannedWeeks,
    p.goalWeightKg,
    p.goalBfPct,
    p.notes,
  ];
}

export async function updateProgram(db: Db, id: number, p: ProgramInput): Promise<void> {
  const error = validateProgram(p);
  if (error) throw new Error(`Invalid program: ${error}`);
  await db.run(`UPDATE ${PROGRAMS} SET ${FIELDS} WHERE id = ?`, [...values(p), id]);
  notifyTablesChanged(PROGRAMS);
}

/**
 * Starts a new phase: programs still running end the day before it starts
 * and stay in history (shaded on the charts).
 */
export async function startProgram(db: Db, p: ProgramInput): Promise<number> {
  const error = validateProgram(p);
  if (error) throw new Error(`Invalid program: ${error}`);
  const id = await db.transaction(async (tx) => {
    await tx.run(`UPDATE ${PROGRAMS} SET end_date = ? WHERE end_date IS NULL AND start_date < ?`, [
      addDays(p.startDate, -1),
      p.startDate,
    ]);
    // A running program that starts the same day or later is replaced, not kept as an empty phase.
    await tx.run(`DELETE FROM ${PROGRAMS} WHERE end_date IS NULL AND start_date >= ?`, [p.startDate]);
    const result = await tx.run(
      `INSERT INTO ${PROGRAMS} (name, type, start_date, start_weight_kg, rate_min_pct, rate_max_pct,
         planned_weeks, goal_weight_kg, goal_bf_pct, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      values(p),
    );
    return result.lastInsertRowId;
  });
  notifyTablesChanged(PROGRAMS);
  return id;
}

/** The planned last day, if the program has a planned length. */
export function plannedEndDate(p: Pick<Program, 'startDate' | 'plannedWeeks'>): IsoDate | null {
  return p.plannedWeeks === null ? null : addDays(p.startDate, p.plannedWeeks * 7 - 1);
}
