/** A nutrition record as the food app wrote it to Health Connect. */
export interface RawNutritionRecord {
  startTime: string;
  name: string | null;
  /** Health Connect's MealType: 1 breakfast, 2 lunch, 3 dinner, 4 snack, 0 unknown. */
  mealType: number;
  /** The app that wrote it (package name). */
  origin: string | null;
  /** Every nutrient it filled in, zero included: kcal for energy, grams for the rest. */
  amounts: Record<string, number>;
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'unknown';
const MEALS: Record<number, Meal> = { 1: 'breakfast', 2: 'lunch', 3: 'dinner', 4: 'snack' };

/** How finely the food app shares what was eaten. */
export type FoodDetail = 'perFood' | 'perMeal' | 'perDay' | 'none';

export interface NutritionRecordsSummary {
  records: number;
  days: number;
  apps: { origin: string; records: number }[];
  /** Records that carry a food name. */
  named: number;
  /** A few of those names, as written. */
  names: string[];
  meals: Record<Meal, number>;
  /** Each nutrient and in how many records it's filled, most first. */
  nutrients: { key: string; records: number }[];
  detail: FoodDetail;
}

const MAX_NAMES = 12;
/** A food a meal: a day of eating comes as many records. */
const PER_FOOD_RECORDS_PER_DAY = 5;
const PER_DAY_RECORDS_PER_DAY = 1.5;

/** What a few days of the food app's records say about what it shares. */
export function summarizeNutritionRecords(records: readonly RawNutritionRecord[]): NutritionRecordsSummary {
  const days = new Set(records.map((r) => r.startTime.slice(0, 10))).size;
  const count = <K extends string>(keys: readonly K[]) => {
    const map = new Map<K, number>();
    for (const key of keys) map.set(key, (map.get(key) ?? 0) + 1);
    return map;
  };

  const apps = [...count(records.map((r) => r.origin ?? '?'))].map(([origin, n]) => ({ origin, records: n }));
  const meals: Record<Meal, number> = { breakfast: 0, lunch: 0, dinner: 0, snack: 0, unknown: 0 };
  for (const r of records) meals[MEALS[r.mealType] ?? 'unknown']++;
  const named = records.filter((r) => r.name !== null);
  const nutrients = [...count(records.flatMap((r) => Object.keys(r.amounts)))]
    .map(([key, n]) => ({ key, records: n }))
    .sort((a, b) => b.records - a.records || (a.key < b.key ? -1 : 1));

  const perDay = days > 0 ? records.length / days : 0;
  const detail: FoodDetail =
    records.length === 0
      ? 'none'
      : perDay <= PER_DAY_RECORDS_PER_DAY
        ? 'perDay'
        : named.length * 2 >= records.length && perDay >= PER_FOOD_RECORDS_PER_DAY
          ? 'perFood'
          : 'perMeal';

  return {
    records: records.length,
    days,
    apps: apps.sort((a, b) => b.records - a.records),
    named: named.length,
    names: [...new Set(named.map((r) => r.name ?? ''))].slice(0, MAX_NAMES),
    meals,
    nutrients,
    detail,
  };
}
