import type { ProgramType } from '../types';

import { ADULT_AGE, ageIn } from './profile';

const HEALTHY_BMI = { min: 18.5, max: 25 };
/** With less than this above the healthy range's lower end, there is nothing to lose. */
const MIN_TO_LOSE_KG = 1;
/** % of body weight a week. Losing faster takes muscle with it. */
const MAX_CUT_PCT = 1;

const kgAt = (bmi: number, heightCm: number) => bmi * (heightCm / 100) ** 2;

/** The healthy weights for a height, by the usual BMI range. Whole kilograms, inside the range. */
export function healthyRange(heightCm: number): { minKg: number; maxKg: number } {
  return { minKg: Math.ceil(kgAt(HEALTHY_BMI.min, heightCm)), maxKg: Math.floor(kgAt(HEALTHY_BMI.max, heightCm)) };
}

export interface GoalBody {
  heightCm: number;
  birthYear: number;
  /** Null before the first weigh-in. */
  weightKg: number | null;
}

export type GoalBlock = 'young' | 'underweight';

/** Why a goal isn't offered to this body, or null. Holding the weight always is. */
export function goalBlock(goal: ProgramType, body: GoalBody, year: number): GoalBlock | null {
  if (goal === 'maintain') return null;
  if (ageIn(year, body.birthYear) < ADULT_AGE) return 'young';
  if (goal === 'cut' && body.weightKg !== null && body.weightKg < healthyRange(body.heightCm).minKg + MIN_TO_LOSE_KG) return 'underweight';
  return null;
}

/** Whether a cut has gone as low as it should: from here on eating less does harm. */
export const isBelowHealthy = (weightKg: number, heightCm: number): boolean => weightKg < healthyRange(heightCm).minKg;

export type UnsafeProgram = GoalBlock | 'tooFast' | 'tooLow';

/** Why a program, however it was typed in, isn't one for this body; or null. */
export function unsafeProgram(
  program: { type: ProgramType; rateMinPct: number; goalWeightKg?: number | null },
  body: GoalBody,
  year: number,
): UnsafeProgram | null {
  const block = goalBlock(program.type, body, year);
  if (block || program.type !== 'cut') return block;
  if (-program.rateMinPct > MAX_CUT_PCT) return 'tooFast';
  return program.goalWeightKg != null && isBelowHealthy(program.goalWeightKg, body.heightCm) ? 'tooLow' : null;
}
