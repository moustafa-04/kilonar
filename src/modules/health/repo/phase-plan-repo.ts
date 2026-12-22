import type { IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

import type { PhaseDraft } from '../logic/phase-plan';
import { PLANNED_PHASES, PROGRAM_RAMPS } from '../tables';
import { PHASE_KINDS, type PhaseKind, type PlannedPhase } from '../types';

interface PhaseRow {
  id: number;
  name: string;
  kind: string;
  start_date: string;
  end_date: string | null;
  rate_min_pct: number;
  rate_max_pct: number;
  program_id: number | null;
  gap_program_id: number | null;
}

const isKind = (value: string): value is PhaseKind => (PHASE_KINDS as readonly string[]).includes(value);

function toPhase(row: PhaseRow): PlannedPhase {
  return {
    id: row.id,
    name: row.name,
    kind: isKind(row.kind) ? row.kind : 'maintain',
    startDate: row.start_date,
    endDate: row.end_date,
    rateMinPct: row.rate_min_pct,
    rateMaxPct: row.rate_max_pct,
    programId: row.program_id,
    gapProgramId: row.gap_program_id,
  };
}

/** Every planned phase, started or not, by start date. */
export async function listPlannedPhases(db: Db): Promise<PlannedPhase[]> {
  return (await db.all<PhaseRow>(`SELECT * FROM ${PLANNED_PHASES} ORDER BY start_date, id`)).map(toPhase);
}

export type PhaseError = 'name' | 'rate' | 'date' | 'end' | 'overlap';

/**
 * Why the phase can't be saved, or null: it needs a name and a rate within
 * ±2% a week, a last day on or after its first, and it can't start on another
 * phase's day nor run into one (before or after it).
 */
export function validatePhase(p: PhaseDraft, others: readonly PlannedPhase[]): PhaseError | null {
  if (p.name.trim() === '') return 'name';
  if (p.rateMinPct > p.rateMaxPct || Math.abs(p.rateMinPct) > 2 || Math.abs(p.rateMaxPct) > 2) return 'rate';
  if (p.endDate !== null && p.endDate < p.startDate) return 'end';
  if (others.some((o) => o.startDate === p.startDate)) return 'date';
  const next = others.filter((o) => o.startDate > p.startDate).sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0];
  const before = others.filter((o) => o.startDate < p.startDate).sort((a, b) => (a.startDate < b.startDate ? 1 : -1))[0];
  if (next && p.endDate !== null && p.endDate >= next.startDate) return 'overlap';
  if (before?.endDate != null && before.endDate >= p.startDate) return 'overlap';
  return null;
}

/** Adds a phase (no id) or changes one that hasn't started. */
export async function savePlannedPhase(db: Db, p: PhaseDraft, id: number | null = null, programId: number | null = null): Promise<number> {
  const values = [p.name.trim(), p.kind, p.startDate, p.endDate, p.rateMinPct, p.rateMaxPct];
  let saved = id ?? 0;
  if (id === null) {
    const result = await db.run(
      `INSERT INTO ${PLANNED_PHASES} (name, kind, start_date, end_date, rate_min_pct, rate_max_pct, program_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [...values, programId],
    );
    saved = result.lastInsertRowId;
  } else {
    await db.run(
      `UPDATE ${PLANNED_PHASES} SET name = ?, kind = ?, start_date = ?, end_date = ?, rate_min_pct = ?, rate_max_pct = ?
       WHERE id = ? AND program_id IS NULL`,
      [...values, id],
    );
  }
  notifyTablesChanged(PLANNED_PHASES);
  return saved;
}

/** The last day of a phase that has started (the running one): the only thing still open to change. */
export async function setPhaseEnd(db: Db, id: number, endDate: IsoDate | null): Promise<void> {
  await db.run(`UPDATE ${PLANNED_PHASES} SET end_date = ? WHERE id = ? AND gap_program_id IS NULL`, [endDate, id]);
  notifyTablesChanged(PLANNED_PHASES);
}

/** Moves a phase that hasn't started to another first day. */
export async function movePhaseStart(db: Db, id: number, startDate: IsoDate): Promise<void> {
  await db.run(`UPDATE ${PLANNED_PHASES} SET start_date = ? WHERE id = ? AND program_id IS NULL`, [startDate, id]);
  notifyTablesChanged(PLANNED_PHASES);
}

/** Removes a phase that hasn't started; a started one stays, it's the program's history. */
export async function deletePlannedPhase(db: Db, id: number): Promise<void> {
  await db.run(`DELETE FROM ${PLANNED_PHASES} WHERE id = ? AND program_id IS NULL`, [id]);
  notifyTablesChanged(PLANNED_PHASES);
}

/** The phase (or the maintenance gap after it) became this program. */
export async function markPhaseStarted(db: Db, id: number, programId: number, kind: 'phase' | 'gap' = 'phase'): Promise<void> {
  const column = kind === 'phase' ? 'program_id' : 'gap_program_id';
  await db.run(`UPDATE ${PLANNED_PHASES} SET ${column} = ? WHERE id = ?`, [programId, id]);
  notifyTablesChanged(PLANNED_PHASES);
}

export interface ProgramRamp {
  programId: number;
  fromKcal: number;
  days: number;
}

/** The program reaches its calories over `days`, starting from `fromKcal`. */
export async function saveProgramRamp(db: Db, ramp: ProgramRamp): Promise<void> {
  await db.run(
    `INSERT INTO ${PROGRAM_RAMPS} (program_id, from_kcal, days) VALUES (?, ?, ?)
     ON CONFLICT(program_id) DO UPDATE SET from_kcal = excluded.from_kcal, days = excluded.days`,
    [ramp.programId, ramp.fromKcal, ramp.days],
  );
  notifyTablesChanged(PROGRAM_RAMPS);
}

export async function getProgramRamp(db: Db, programId: number): Promise<ProgramRamp | null> {
  const row = await db.first<{ program_id: number; from_kcal: number; days: number }>(
    `SELECT program_id, from_kcal, days FROM ${PROGRAM_RAMPS} WHERE program_id = ?`,
    [programId],
  );
  return row ? { programId: row.program_id, fromKcal: row.from_kcal, days: row.days } : null;
}
