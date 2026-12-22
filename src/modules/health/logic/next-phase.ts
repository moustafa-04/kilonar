import { daysBetween, type IsoDate } from '@/core/dates';

import type { ProgramInput } from '../repo/programs-repo';
import type { Program } from '../types';

import type { FatForecast, FirstStop } from './forecast';
import { bandFromInput } from './projection';

/** What the program runs into this close is worth planning for. */
export const NEXT_PHASE_DAYS = 21;
/** A mini-cut takes body fat this far under the limit, so the next bulk has room. */
const MINI_CUT_BF_DROP = 3;
const KCAL_PER_KG = 7700;

export type PhaseKind = 'miniCut' | 'maintain' | 'leanBulk';

export interface PhasePlan {
  kind: PhaseKind;
  program: ProgramInput;
  /** The change in daily calories it asks for against maintenance, at the middle of its band. */
  kcalPerDay: number;
}

/**
 * The phase after this one, once it runs into its body-fat limit, its goal
 * weight or its planned end (within 3 weeks):
 * - a bulk that reached the body-fat limit: a 6-week mini-cut at 0.5–0.75% a week, 3 points of body fat down;
 * - a bulk that reached its weight or its end, or a cut that's done: 4 weeks at maintenance first;
 * - maintenance that's done: a 16-week lean bulk at 0.25–0.5% a week.
 */
export function nextPhase(input: {
  program: Pick<Program, 'type' | 'goalBfPct'>;
  stop: FirstStop | null;
  fat: FatForecast | null;
  weightKg: number;
  date: IsoDate;
}): PhasePlan | null {
  const { program, stop, fat, weightKg, date } = input;
  if (!stop || (stop.date !== null && daysBetween(date, stop.date) > NEXT_PHASE_DAYS)) return null;

  const plan = (kind: PhaseKind, type: ProgramInput['type'], low: number, high: number, weeks: number, goalBfPct: number | null): PhasePlan => {
    const band = bandFromInput(type, low, high);
    const midPct = (band.rateMinPct + band.rateMaxPct) / 2;
    return {
      kind,
      program: {
        name: '',
        type,
        startDate: date,
        startWeightKg: Math.round(weightKg * 10) / 10,
        ...band,
        plannedWeeks: weeks,
        goalWeightKg: null,
        goalBfPct,
        notes: null,
      },
      kcalPerDay: Math.round(((midPct / 100) * weightKg * KCAL_PER_KG) / 7 / 10) * 10,
    };
  };

  if (program.type === 'bulk' && stop.what === 'fat') {
    const from = fat?.pct ?? program.goalBfPct;
    const goal = from === null || from === undefined ? null : Math.round((from - MINI_CUT_BF_DROP) * 10) / 10;
    return plan('miniCut', 'cut', 0.5, 0.75, 6, goal);
  }
  if (program.type === 'maintain') return plan('leanBulk', 'bulk', 0.25, 0.5, 16, null);
  return plan('maintain', 'maintain', 0, 0.1, 4, null);
}
