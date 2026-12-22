import type { ProgramType } from '../types';

import { dailyKcalForRate } from './calorie-target';
import type { DataIssue, TdeeConfidence } from './tdee';

/** Where the week's TDEE came from, most trustworthy first. */
export type TdeeSource = 'calibrated' | 'scale' | 'model' | 'bmr';

/** One reason behind the week's surplus, shown as a sentence. */
export type TargetNote =
  /** The program's planned surplus: the middle of its rate band. */
  | { kind: 'base'; ratePct: number; kcal: number }
  /** In the program's first two weeks: weight moves are mostly water, nothing is corrected. */
  | { kind: 'transition'; daysLeft: number }
  /** The TDEE is measured from their own intake and weight, so the rate is already in it. */
  | { kind: 'measured' }
  /** Formula-only TDEE: the actual rate corrects it. */
  | { kind: 'rate'; actualPct: number; kcal: number }
  /** `outside`: off the band, but by less than the rate can be measured to, so it isn't acted on. */
  | { kind: 'rateOk'; actualPct: number; outside?: 'above' | 'below' }
  /** Waist growing too fast during a bulk: likely too much fat, so a smaller surplus. */
  | { kind: 'waist'; cmPerMonth: number; kcal: number }
  /** Too fast only by one waist taken before the bathroom: nothing cut until another measurement says so. */
  | { kind: 'waistUnconfirmed'; cmPerMonth: number }
  /** The surplus hit the safe range for the program. */
  | { kind: 'bounded'; kcal: number }
  /** The TDEE was raised to 1.2 × BMR. */
  | { kind: 'floor' }
  /** The very first target: formulas only, nothing eaten or weighed yet to check them against. */
  | { kind: 'first' }
  /** Held at `kcal`, the least to eat without a doctor. */
  | { kind: 'minimum'; kcal: number }
  /** A cut went under the healthy weight for the height: no deficit any more. */
  | { kind: 'underweight' }
  /** The target moved only the weekly maximum toward `rawKcal`. */
  | { kind: 'capped'; rawKcal: number; maxKcal: number }
  /** How far to trust this week's measurement from food and weight, and what limits it. */
  | { kind: 'confidence'; level: TdeeConfidence; marginKcal: number | null; issues: DataIssue[] }
  /** The personal factor moved part of the way toward what the scale showed this week. */
  | { kind: 'calibration'; previous: number; observed: number; factor: number }
  /** Too little food or weight logged lately: last week's target stands. */
  | { kind: 'held' }
  /** The formula moved less than the noise (`rawKcal`): last week's target stands. */
  | { kind: 'steady'; rawKcal: number }
  /** This much of the weight is creatine water: left out of the TDEE and the rate. */
  | { kind: 'creatineWater'; kg: number }
  /** The scale is off its line right now, and the target moved (`changeKcal`) the way that pushes it; `held`: it was stopped. */
  | { kind: 'fluctuation'; direction: 'up' | 'down'; kg: number; changeKcal: number; held: boolean };

export interface SurplusInput {
  programType: ProgramType;
  rateMinPct: number;
  rateMaxPct: number;
  bodyWeightKg: number;
  /** Trend rate, % of body weight per week; null when unknown. */
  ratePctPerWeek: number | null;
  /** Days since the program started. */
  programDays: number;
  tdeeSource: TdeeSource;
  /** From the waist-vs-weight check; null without measurements. */
  waistCmPerMonth: number | null;
  waistMaxCmPerMonth: number;
  /** The pace is over the limit only because of one waist taken before the bathroom. */
  waistUnconfirmed?: boolean;
}

/**
 * No corrections in a program's first 3 weeks: two weeks of water and
 * glycogen shifts, plus a week for the trend rate to leave them behind.
 */
export const SURPLUS_SETTLE_DAYS = 21;

/** How much of the rate gap one week corrects: half, so noise doesn't swing the target. */
const RATE_GAIN = 0.5;
const MAX_RATE_CORRECTION = 150;
/**
 * The 14-day trend rate is only good to about this, %/week (water). A reading
 * this close to the band is no reason to act: chasing it swung the target
 * up and down week after week in simulations.
 */
const RATE_NOISE_PCT = 0.1;

const BOUNDS: Record<ProgramType, [number, number]> = {
  // A lean bulk: enough to grow, little enough to stay lean.
  bulk: [100, 500],
  cut: [-1000, -150],
  maintain: [-150, 150],
};

/**
 * The daily surplus (deficit when negative) to add to the TDEE, and why.
 *
 * Starts from the program's planned rate (lean bulk 0.25–0.5 %/week ≈ +300
 * kcal at 75 kg), then adapts:
 * - while the TDEE is formulas only, the real rate of gain corrects it;
 *   once intake vs weight is measured, that already holds the rate;
 * - a waist growing faster than allowed halves a bulk's surplus, but never on
 *   one reading taken before the bathroom alone;
 * - nothing is corrected in a program's first three weeks (water weight).
 */
export function smartSurplus(input: SurplusInput): { surplusKcal: number; notes: TargetNote[] } {
  const { programType, bodyWeightKg, ratePctPerWeek } = input;
  const midRate = (input.rateMinPct + input.rateMaxPct) / 2;
  const base = dailyKcalForRate(midRate, bodyWeightKg);
  const notes: TargetNote[] = [{ kind: 'base', ratePct: midRate, kcal: base }];
  let surplus = base;

  const inTransition = input.programDays < SURPLUS_SETTLE_DAYS;
  if (inTransition) {
    notes.push({ kind: 'transition', daysLeft: SURPLUS_SETTLE_DAYS - input.programDays });
  } else if (input.tdeeSource === 'calibrated' || input.tdeeSource === 'scale') {
    notes.push({ kind: 'measured' });
  } else if (ratePctPerWeek !== null) {
    if (ratePctPerWeek >= input.rateMinPct - RATE_NOISE_PCT && ratePctPerWeek <= input.rateMaxPct + RATE_NOISE_PCT) {
      const outside =
        ratePctPerWeek > input.rateMaxPct ? 'above' : ratePctPerWeek < input.rateMinPct ? 'below' : undefined;
      notes.push(outside ? { kind: 'rateOk', actualPct: ratePctPerWeek, outside } : { kind: 'rateOk', actualPct: ratePctPerWeek });
    } else {
      const gap = dailyKcalForRate(midRate - ratePctPerWeek, bodyWeightKg) * RATE_GAIN;
      const kcal = Math.max(-MAX_RATE_CORRECTION, Math.min(MAX_RATE_CORRECTION, gap));
      surplus += kcal;
      notes.push({ kind: 'rate', actualPct: ratePctPerWeek, kcal });
    }
  }

  if (
    programType === 'bulk' &&
    !inTransition &&
    input.waistCmPerMonth !== null &&
    input.waistCmPerMonth > input.waistMaxCmPerMonth
  ) {
    if (input.waistUnconfirmed) {
      notes.push({ kind: 'waistUnconfirmed', cmPerMonth: input.waistCmPerMonth });
    } else {
      const kcal = -surplus / 2;
      surplus += kcal;
      notes.push({ kind: 'waist', cmPerMonth: input.waistCmPerMonth, kcal });
    }
  }

  const [min, max] = BOUNDS[programType];
  const bounded = Math.max(min, Math.min(max, surplus));
  if (bounded !== surplus) notes.push({ kind: 'bounded', kcal: bounded });
  return { surplusKcal: bounded, notes };
}
