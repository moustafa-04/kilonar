import type { ActivityLevel, Sex } from '../settings';

/** What the formulas were made for, and what the store's rules allow. */
export const PROFILE_LIMITS = {
  heightCm: { min: 120, max: 230 },
  age: { min: 13, max: 100 },
} as const;

/** Under this age the app only helps to hold a weight: losing or gaining is a doctor's call. */
export const ADULT_AGE = 18;

export const ageIn = (year: number, birthYear: number): number => year - birthYear;

export const isValidHeight = (cm: number | null): cm is number =>
  cm !== null && cm >= PROFILE_LIMITS.heightCm.min && cm <= PROFILE_LIMITS.heightCm.max;

export function isValidBirthYear(birthYear: number | null, year: number): birthYear is number {
  if (birthYear === null || !Number.isInteger(birthYear)) return false;
  const age = ageIn(year, birthYear);
  return age >= PROFILE_LIMITS.age.min && age <= PROFILE_LIMITS.age.max;
}

/** Eating less than this a day for weeks needs a doctor's eye: no target goes under it. */
const MINIMUM_KCAL: Record<Sex, number> = { male: 1500, female: 1200 };

export const minimumKcal = (sex: Sex): number => MINIMUM_KCAL[sex];

/** Total over resting energy on a day without training, from mostly sitting to on your feet. */
const DAY_FACTOR: Record<ActivityLevel, number> = { sitting: 1.25, light: 1.4, active: 1.6 };
/** What one training day a week adds to every day of it. */
const TRAINING_DAY_FACTOR = 0.035;

/**
 * Resting energy × this = a first guess at the day's burn, for someone whose
 * steps the app can't see. Close to the usual tables: sitting with three
 * workouts a week is 1.36, some walking with four is 1.54.
 */
export function activityFactor(level: ActivityLevel, trainingDaysPerWeek: number): number {
  return DAY_FACTOR[level] + TRAINING_DAY_FACTOR * Math.min(7, Math.max(0, trainingDaysPerWeek));
}
