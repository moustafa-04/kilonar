export interface Range {
  min: number;
  max: number;
}

export type RangeStatus = 'below' | 'within' | 'above';

export function rangeStatus(value: number, range: Range): RangeStatus {
  return value < range.min ? 'below' : value > range.max ? 'above' : 'within';
}

export const SLEEP_TARGET_HOURS: Range = { min: 7.5, max: 9 };

export interface MacroBody {
  weightKg: number;
  heightCm: number;
  /** Trains with weights: muscle to build, or to keep through a cut. */
  trains: boolean;
}

/** Protein, g per kg of the reference weight. */
const PROTEIN_G_PER_KG: Record<'training' | 'resting', Range> = { training: { min: 1.6, max: 2.2 }, resting: { min: 1.2, max: 1.6 } };
const FAT_SHARE: Range = { min: 0.2, max: 0.35 };
/** Most of the weight above this BMI is fat, which needs little protein. */
const REFERENCE_BMI = 27;
const ABOVE_REFERENCE_SHARE = 0.25;

/** The weight grams per kg are counted on: the body's own, or for a high one nearer to the healthy range. */
export function referenceWeightKg({ weightKg, heightCm }: Pick<MacroBody, 'weightKg' | 'heightCm'>): number {
  const limit = REFERENCE_BMI * (heightCm / 100) ** 2;
  return weightKg <= limit ? weightKg : limit + ABOVE_REFERENCE_SHARE * (weightKg - limit);
}

/**
 * The day's ranges: protein by body weight, 20–35% of the calories as fat,
 * and carbs from what those two leave, so the three always fit the target.
 */
export function macroTargets(body: MacroBody, kcal: number): { proteinG: Range; fatG: Range; carbsG: Range } {
  const perKg = PROTEIN_G_PER_KG[body.trains ? 'training' : 'resting'];
  const reference = referenceWeightKg(body);
  const proteinG = { min: perKg.min * reference, max: perKg.max * reference };
  const fatG = { min: (FAT_SHARE.min * kcal) / 9, max: (FAT_SHARE.max * kcal) / 9 };
  const carbsLeft = (protein: number, fat: number) => Math.max(0, (kcal - protein * 4 - fat * 9) / 4);
  return { proteinG, fatG, carbsG: { min: carbsLeft(proteinG.max, fatG.max), max: carbsLeft(proteinG.min, fatG.min) } };
}
