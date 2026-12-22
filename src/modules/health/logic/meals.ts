import { foodKey } from './food-pareto';

/** What a meal brings; null is not given, never 0. */
export interface MealValues {
  name: string | null;
  kcal: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export type DayTotals = Omit<MealValues, 'name'>;

/** The meals with a macro written down must make up this much of the day's calories for the day's sum to say something. */
const KNOWN_SHARE = 0.75;

/**
 * The day out of its meals. A macro given for only part of the day stays
 * unknown: the rest of the day isn't 0 g of protein, it's just not written.
 */
export function dayTotals(meals: readonly MealValues[]): DayTotals {
  const kcal = meals.reduce((sum, m) => sum + m.kcal, 0);
  const sum = (of: (m: MealValues) => number | null) => {
    const known = meals.filter((m) => of(m) !== null);
    if (known.length === 0 || known.reduce((s, m) => s + m.kcal, 0) < kcal * KNOWN_SHARE) return null;
    return Math.round(known.reduce((s, m) => s + (of(m) ?? 0), 0) * 10) / 10;
  };
  return { kcal: Math.round(kcal), proteinG: sum((m) => m.proteinG), carbsG: sum((m) => m.carbsG), fatG: sum((m) => m.fatG) };
}

/** Calories out of the macros, for when only those are on the packet; null with none of them. */
export function kcalOfMacros(m: Pick<MealValues, 'proteinG' | 'carbsG' | 'fatG'>): number | null {
  if (m.proteinG === null && m.carbsG === null && m.fatG === null) return null;
  return Math.round((m.proteinG ?? 0) * 4 + (m.carbsG ?? 0) * 4 + (m.fatG ?? 0) * 9);
}

/** Typing "ارز" finds "أرز": the hamza, the teh marbuta and the final yeh are often left out. */
const searchKey = (text: string) => foodKey(text).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

/**
 * What was eaten lately, one per name as it was last time, the most frequent
 * first. `foods` comes newest first.
 */
export function usualFoods<T extends { name: string }>(foods: readonly T[]): T[] {
  const byName = new Map<string, { food: T; times: number }>();
  for (const food of foods) {
    const key = foodKey(food.name);
    const seen = byName.get(key);
    if (seen) seen.times++;
    else byName.set(key, { food, times: 1 });
  }
  // Sorting is stable: with the same count, the one eaten last stays first.
  return [...byName.values()].sort((a, b) => b.times - a.times).map((f) => f.food);
}

/** The ones with what's typed so far in their name. */
export function matchingFoods<T extends { name: string }>(foods: readonly T[], typed: string): T[] {
  const key = searchKey(typed);
  return key === '' ? [...foods] : foods.filter((f) => searchKey(f.name).includes(key));
}
