import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { Program } from '../types';

/** 1-based week of the program on `date`; 0 before it starts. */
export function programWeek(program: Pick<Program, 'startDate'>, date: IsoDate): number {
  const days = daysBetween(program.startDate, date);
  return days < 0 ? 0 : Math.floor(days / 7) + 1;
}

/** The program's %BW/week band converted to kg/week for a given body weight. */
export function targetKgPerWeek(
  program: Pick<Program, 'rateMinPct' | 'rateMaxPct'>,
  bodyWeightKg: number,
): { minKg: number; maxKg: number } {
  return {
    minKg: (program.rateMinPct / 100) * bodyWeightKg,
    maxKg: (program.rateMaxPct / 100) * bodyWeightKg,
  };
}

/** The program running on `date` (the latest one to start, if they overlap). */
export function programOn<P extends Pick<Program, 'startDate' | 'endDate'>>(
  programs: readonly P[],
  date: IsoDate,
): P | null {
  let found: P | null = null;
  for (const p of programs) {
    const running = p.startDate <= date && (p.endDate === null || date <= p.endDate);
    if (running && (!found || p.startDate >= found.startDate)) found = p;
  }
  return found;
}

/** How far the trend has come from the start weight toward the goal, kg: never under 0 nor past the goal. Null without a goal weight. */
export function goalProgress(
  program: Pick<Program, 'startWeightKg' | 'goalWeightKg'>,
  trendKg: number,
): { doneKg: number; totalKg: number } | null {
  if (program.goalWeightKg === null || program.goalWeightKg === program.startWeightKg) return null;
  const totalKg = Math.abs(program.goalWeightKg - program.startWeightKg);
  const toward = Math.sign(program.goalWeightKg - program.startWeightKg) * (trendKg - program.startWeightKg);
  return { doneKg: Math.min(totalKg, Math.max(0, toward)), totalKg };
}

export interface BandPoint {
  date: IsoDate;
  minKg: number;
  maxKg: number;
}

/**
 * Where the weight should be on each day if it grew (or shrank) exactly at
 * the program's min and max rates, compounding weekly % of body weight from
 * the start weight. One point per day from the start through `until`.
 */
export function targetBand(
  program: Pick<Program, 'startDate' | 'startWeightKg' | 'rateMinPct' | 'rateMaxPct'>,
  until: IsoDate,
): BandPoint[] {
  const points: BandPoint[] = [];
  for (let date = program.startDate; date <= until; date = addDays(date, 1)) {
    const weeks = daysBetween(program.startDate, date) / 7;
    points.push({
      date,
      minKg: program.startWeightKg * (1 + program.rateMinPct / 100) ** weeks,
      maxKg: program.startWeightKg * (1 + program.rateMaxPct / 100) ** weeks,
    });
  }
  return points;
}
