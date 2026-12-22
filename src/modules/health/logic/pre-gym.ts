import type { WorkoutFocus } from '@/core/modules/types';

import { type MacroBody, referenceWeightKg } from './macros';

/** Green, yellow, red. */
export type FuelLevel = 'good' | 'low' | 'veryLow';
export type ReadinessBadge = 'go' | 'charge' | 'empty';
/** Before the window the numbers are still filling up; after it the workout is over. */
export type BriefingPhase = 'early' | 'window' | 'after';

export const PRE_GYM = {
  /** Of the day's carbs, eaten by the workout; more before legs or a full-body day. */
  carbShare: 0.45,
  bigDayCarbShare: 0.5,
  /** Of the usual day's sodium, by the workout. */
  sodiumShare: 0.5,
  /** Without a usual yet (5 days of sodium), the usual day is taken as this. */
  defaultUsualSodiumMg: 3000,
  /** From here the day's walking has started on the glycogen. */
  stepsHigh: 10_000,
  /** Extra carbs per 1,000 steps above that. */
  carbsPer1000Steps: 5,
  /** Under this share of its target a fuel is very low (red). */
  veryLowShare: 0.6,
  /** For sodium, red under this share of the usual. */
  sodiumVeryLowShare: 0.3,
  /** The briefing judges from 3 hours before the usual start to 2 hours after it. */
  windowBeforeMin: 180,
  windowAfterMin: 120,
  /** Carb target: protein 2 g/kg and a quarter of the calories as fat, the rest carbs, up to 6 g/kg. */
  proteinGPerKg: 2,
  fatShare: 0.25,
  carbsMaxGPerKg: 6,
  /** Before there is a calorie target. */
  carbsGPerKg: 4,
} as const;

/** The day's carbs: what today's calories leave after protein and fat, up to 6 g per kg. */
export function dayCarbTargetG(kcalTarget: number | null, body: Pick<MacroBody, 'weightKg' | 'heightCm'>): number {
  const kg = referenceWeightKg(body);
  if (kcalTarget === null) return PRE_GYM.carbsGPerKg * kg;
  const left = kcalTarget - PRE_GYM.proteinGPerKg * kg * 4 - PRE_GYM.fatShare * kcalTarget;
  return Math.min(PRE_GYM.carbsMaxGPerKg * kg, Math.max(0, left / 4));
}

export function phaseOf(minutesToStart: number | null): BriefingPhase {
  if (minutesToStart === null) return 'window';
  if (minutesToStart > PRE_GYM.windowBeforeMin) return 'early';
  return minutesToStart < -PRE_GYM.windowAfterMin ? 'after' : 'window';
}

export interface PreGymInput {
  /** Eaten today so far; null when nothing has come in. */
  carbsG: number | null;
  sodiumMg: number | null;
  usualSodiumMg: number | null;
  steps: number | null;
  /** The day's carbs (see dayCarbTargetG); null without a body weight. */
  dayCarbsG: number | null;
  focus: WorkoutFocus | null;
  minutesToStart: number | null;
}

export interface PreGymBriefing {
  phase: BriefingPhase;
  badge: ReadinessBadge;
  carbs: { level: FuelLevel; eatenG: number; targetG: number | null; missingG: number };
  sodium: { level: FuelLevel; eatenMg: number; targetMg: number; missingMg: number; usualKnown: boolean };
  steps: { level: FuelLevel; steps: number | null; extraCarbsG: number };
  /** Carbs to add before the workout: what's missing plus what the walking used. */
  addCarbsG: number;
  addSodiumMg: number;
}

const levelOf = (share: number, veryLow: number): FuelLevel => (share >= 1 ? 'good' : share >= veryLow ? 'low' : 'veryLow');

/**
 * Ready to train? Carbs against their share of the day's target, sodium
 * against half the usual day, and the day's steps. Green when all three
 * are fine, red when carbs and sodium are both very low, yellow otherwise.
 */
export function preGymBriefing(input: PreGymInput): PreGymBriefing {
  const big = input.focus === 'legs' || input.focus === 'full';
  const carbTarget = input.dayCarbsG === null ? null : input.dayCarbsG * (big ? PRE_GYM.bigDayCarbShare : PRE_GYM.carbShare);
  const eatenG = input.carbsG ?? 0;
  const carbLevel = carbTarget === null ? 'good' : levelOf(eatenG / carbTarget, PRE_GYM.veryLowShare);

  const usual = input.usualSodiumMg ?? PRE_GYM.defaultUsualSodiumMg;
  const sodiumTarget = usual * PRE_GYM.sodiumShare;
  const eatenMg = input.sodiumMg ?? 0;
  const sodiumLevel = levelOf(eatenMg / sodiumTarget, PRE_GYM.sodiumVeryLowShare / PRE_GYM.sodiumShare);

  const over = input.steps === null ? 0 : Math.max(0, input.steps - PRE_GYM.stepsHigh);
  const extraCarbsG = (over / 1000) * PRE_GYM.carbsPer1000Steps;
  const stepsLevel: FuelLevel = over > 0 ? 'low' : 'good';

  const missingG = carbTarget === null ? 0 : Math.max(0, carbTarget - eatenG);
  const badge: ReadinessBadge =
    carbLevel === 'veryLow' && sodiumLevel === 'veryLow'
      ? 'empty'
      : carbLevel === 'good' && sodiumLevel === 'good' && stepsLevel === 'good'
        ? 'go'
        : 'charge';

  return {
    phase: phaseOf(input.minutesToStart),
    badge,
    carbs: { level: carbLevel, eatenG, targetG: carbTarget, missingG },
    sodium: { level: sodiumLevel, eatenMg, targetMg: sodiumTarget, missingMg: Math.max(0, sodiumTarget - eatenMg), usualKnown: input.usualSodiumMg !== null },
    steps: { level: stepsLevel, steps: input.steps, extraCarbsG },
    addCarbsG: missingG + extraCarbsG,
    addSodiumMg: Math.max(0, sodiumTarget - eatenMg),
  };
}

/** "40–50": what to add, as a 10 g range starting at the amount rounded down. */
export function carbRange(grams: number): [number, number] {
  const low = Math.max(10, Math.floor(grams / 10) * 10);
  return [low, low + 10];
}
