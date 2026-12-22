import type { IsoDate } from '@/core/dates';
import { formatDecimal, parseDecimal } from '@/core/i18n/format';

import { goalBlock, healthyRange } from '../logic/healthy-weight';
import { ageIn, isValidBirthYear, isValidHeight, PROFILE_LIMITS } from '../logic/profile';
import { bandFromInput, DEFAULT_RATES, weeksToReach } from '../logic/projection';
import { isValidWeight } from '../repo/daily-log-repo';
import type { ProgramInput } from '../repo/programs-repo';
import type { ActivityLevel, Sex } from '../settings';
import type { ProgramType } from '../types';

/** The answers of the first-run setup as typed, so a half-filled step comes back the way it was left. */
export interface SetupDraft {
  sex: Sex | null;
  birthYear: string;
  heightCm: string;
  weightKg: string;
  goal: ProgramType | null;
  goalWeightKg: string;
  pace: Pace;
  activity: ActivityLevel | null;
  trainingDays: number | null;
}

export const EMPTY_DRAFT: SetupDraft = {
  sex: null,
  birthYear: '',
  heightCm: '',
  weightKg: '',
  goal: null,
  goalWeightKg: '',
  pace: 'moderate',
  activity: null,
  trainingDays: null,
};

export interface SetupBody {
  sex: Sex;
  birthYear: number;
  heightCm: number;
  weightKg: number;
}

export type BodyProblem = 'sex' | 'birthYear' | 'tooYoung' | 'height' | 'weight';

/** The body as answered, or the first thing missing or wrong in it. */
export function readBody(draft: SetupDraft, year: number): SetupBody | BodyProblem {
  if (draft.sex === null) return 'sex';
  const birthYear = parseDecimal(draft.birthYear);
  if (!isValidBirthYear(birthYear, year)) {
    const age = birthYear === null ? null : ageIn(year, birthYear);
    return age !== null && age >= 0 && age < PROFILE_LIMITS.age.min ? 'tooYoung' : 'birthYear';
  }
  const typed = parseDecimal(draft.heightCm);
  // "1.75" is a height too, in meters.
  const heightCm = typed !== null && typed < 3 ? Math.round(typed * 100) : typed;
  if (!isValidHeight(heightCm)) return 'height';
  const weightKg = parseDecimal(draft.weightKg);
  if (weightKg === null || !isValidWeight(weightKg)) return 'weight';
  return { sex: draft.sex, birthYear, heightCm, weightKg };
}

/** Above the healthy range a tenth of the weight is a good first goal; inside it, half of that. */
const FIRST_LOSS = { above: 0.1, inside: 0.05 };
const FIRST_GAIN = 0.05;

/** A first goal weight to start from, whole kilograms; '' when there is none to give. */
export function suggestedGoalWeight(goal: ProgramType, { heightCm, weightKg }: SetupBody): string {
  if (goal === 'maintain') return '';
  if (goal === 'bulk') return String(Math.max(Math.floor(weightKg) + 1, Math.round(weightKg * (1 + FIRST_GAIN))));
  const { minKg, maxKg } = healthyRange(heightCm);
  const share = weightKg > maxKg ? FIRST_LOSS.above : FIRST_LOSS.inside;
  return String(Math.max(minKg, Math.min(Math.ceil(weightKg) - 1, Math.round(weightKg * (1 - share)))));
}

export const PACES = ['gentle', 'moderate', 'fast'] as const;
export type Pace = (typeof PACES)[number];

/** % of body weight per week. A cut never goes over 1: faster takes muscle with it. */
const PACE_RATES: Record<'cut' | 'bulk', Record<Pace, { low: number; high: number }>> = {
  cut: { gentle: { low: 0.25, high: 0.5 }, moderate: { low: 0.5, high: 0.75 }, fast: { low: 0.75, high: 1 } },
  bulk: { gentle: { low: 0.125, high: 0.25 }, moderate: { low: 0.25, high: 0.5 }, fast: { low: 0.5, high: 0.75 } },
};

/** The program's band for a goal, signed. */
export function paceBand(goal: ProgramType, pace: Pace): { rateMinPct: number; rateMaxPct: number } {
  const { low, high } = goal === 'maintain' ? DEFAULT_RATES.maintain : PACE_RATES[goal][pace];
  return bandFromInput(goal, low, high);
}

export type GoalProblem = 'goal' | 'goalWeight' | 'notLower' | 'notHigher' | 'tooLow';

export interface SetupGoal {
  type: ProgramType;
  /** Null when holding the weight. */
  weightKg: number | null;
  rateMinPct: number;
  rateMaxPct: number;
  /** To get there at the middle of the band; null when holding. */
  weeks: number | null;
}

/** The goal as answered, or the first thing missing or wrong in it. */
export function readGoal(draft: SetupDraft, body: SetupBody, year: number): SetupGoal | GoalProblem {
  const type = draft.goal;
  if (type === null || goalBlock(type, body, year) !== null) return 'goal';
  const band = paceBand(type, draft.pace);
  if (type === 'maintain') return { type, weightKg: null, ...band, weeks: null };
  const weightKg = parseDecimal(draft.goalWeightKg);
  if (weightKg === null || !isValidWeight(weightKg)) return 'goalWeight';
  if (type === 'cut' && weightKg >= body.weightKg) return 'notLower';
  if (type === 'bulk' && weightKg <= body.weightKg) return 'notHigher';
  if (type === 'cut' && weightKg < healthyRange(body.heightCm).minKg) return 'tooLow';
  return { type, weightKg, ...band, weeks: weeksToReach(body.weightKg, weightKg, (band.rateMinPct + band.rateMaxPct) / 2) };
}

export type DayProblem = 'activity' | 'trainingDays';

export interface SetupDay {
  activityLevel: ActivityLevel;
  trainingDays: number;
}

export function readDay(draft: SetupDraft): SetupDay | DayProblem {
  if (draft.activity === null) return 'activity';
  if (draft.trainingDays === null) return 'trainingDays';
  return { activityLevel: draft.activity, trainingDays: draft.trainingDays };
}

/** Kilograms a week at the middle of a band, signed. */
export const kgPerWeek = (weightKg: number, band: { rateMinPct: number; rateMaxPct: number }): number =>
  (weightKg * (band.rateMinPct + band.rateMaxPct)) / 200;

export function programOf(goal: SetupGoal, body: SetupBody, name: string, date: IsoDate): ProgramInput {
  return {
    name,
    type: goal.type,
    startDate: date,
    startWeightKg: body.weightKg,
    rateMinPct: goal.rateMinPct,
    rateMaxPct: goal.rateMaxPct,
    // It runs until the goal weight, however long that takes: a length is for those who set one later.
    plannedWeeks: null,
    goalWeightKg: goal.weightKg,
    goalBfPct: null,
    notes: null,
  };
}

/** After the body changed: a goal it still fits stays, one it doesn't is asked again. */
export function keepGoal(draft: SetupDraft, body: SetupBody, year: number): SetupDraft {
  if (draft.goal === null || typeof readGoal(draft, body, year) === 'object') return draft;
  if (goalBlock(draft.goal, body, year) !== null) return { ...draft, goal: null, goalWeightKg: '' };
  return { ...draft, goalWeightKg: suggestedGoalWeight(draft.goal, body) };
}

/** "82.5", "82": as typed on a scale. */
export const kgText = (kg: number): string => formatDecimal(kg, 0, 1);
