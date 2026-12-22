import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { CLEAN_SCORE, type CleanScore, cleanScore, type FoodFlag, foodFlags } from './logic/clean-score';
import { type FoodEntry, listFoodEntries, MANUAL_ORIGIN } from './repo/food-entries-repo';

export interface FlaggedFood {
  name: string;
  kcal: number;
  flags: FoodFlag[];
}

export interface CleanEatingOverview {
  /** The week's food is all logged by hand: this score will have nothing to say. */
  byHand: boolean;
  /** Today so far; null before any food comes in. */
  today: CleanScore | null;
  /** Clean calories as a share of today's, and how many. */
  cleanKcal: number;
  totalKcal: number;
  /** Today's foods that are off the diet or very fatty, biggest first: never rice, oats, eggs, fruit or dates. */
  flagged: FlaggedFood[];
  /** Yesterday, a finished day. */
  yesterday: number | null;
  /** Finished days of the last 7 with food, and how many of them reached 80. */
  days: number;
  cleanDays: number;
}

const WEEK_DAYS = 7;
const MAX_FLAGGED = 3;

const byDate = (entries: readonly FoodEntry[]) => {
  const map = new Map<IsoDate, FoodEntry[]>();
  for (const e of entries) map.set(e.date, [...(map.get(e.date) ?? []), e]);
  return map;
};

/** The clean-eating score of today and the week, from each food the food app wrote. */
export async function loadCleanEating(db: Db, date: IsoDate): Promise<CleanEatingOverview> {
  const entries = await listFoodEntries(db, addDays(date, -WEEK_DAYS), date);
  // By hand there's no salt, sugar or fiber to judge by.
  const days = byDate(entries.filter((e) => e.origin !== MANUAL_ORIGIN));
  const todays = days.get(date) ?? [];
  const scored = (d: IsoDate) => {
    const foods = days.get(d);
    return foods && foods.length > 0 ? cleanScore(foods).score : null;
  };

  const today = todays.length > 0 ? cleanScore(todays) : null;
  const flagged: FlaggedFood[] = [];
  let cleanKcal = 0;
  for (const food of todays) {
    const flags = foodFlags(food, today?.sodium.mg ?? null);
    if (flags.length === 0) cleanKcal += food.kcal;
    else flagged.push({ name: food.name ?? '—', kcal: food.kcal, flags });
  }
  const past: number[] = [];
  for (let i = 1; i <= WEEK_DAYS; i++) {
    const score = scored(addDays(date, -i));
    if (score !== null) past.push(score);
  }

  return {
    byHand: entries.length > 0 && days.size === 0,
    today,
    cleanKcal,
    totalKcal: todays.reduce((s, f) => s + f.kcal, 0),
    flagged: flagged.sort((a, b) => b.kcal - a.kcal).slice(0, MAX_FLAGGED),
    yesterday: scored(addDays(date, -1)),
    days: past.length,
    cleanDays: past.filter((s) => s >= CLEAN_SCORE).length,
  };
}
