import { RAMADAN_RULES } from './rules';

/** Every number of the Ramadan mode lives in the rules. */
export const RAMADAN = RAMADAN_RULES;

/** 'auto' follows the fasting days; 'on' every night, for fasts outside Ramadan; 'off' never. */
export const RAMADAN_MODES = ['auto', 'on', 'off'] as const;
export type RamadanMode = (typeof RAMADAN_MODES)[number];

export const RAMADAN_MEALS = ['iftar', 'midnight', 'suhoor'] as const;
export type RamadanMeal = (typeof RAMADAN_MEALS)[number];
/** Percent of the day's calories and protein per meal; adds up to 100. */
export type MealShares = Record<RamadanMeal, number>;

/** Shares as set, made whole: each within bounds, the suhoor takes what's left. */
export function normalShares(shares: MealShares): MealShares {
  const clamp = (v: number) => Math.min(RAMADAN.maxSharePct, Math.max(RAMADAN.minSharePct, Math.round(v)));
  const iftar = clamp(shares.iftar);
  const midnight = clamp(Math.min(shares.midnight, 100 - iftar - RAMADAN.minSharePct));
  return { iftar, midnight, suhoor: 100 - iftar - midnight };
}

/** When to drink, against Maghrib, the midnight meal, Suhoor and Fajr, and each slot's share. */
export type WaterSlotKind = 'iftar' | 'afterIftar' | 'evening' | 'midnight' | 'beforeSleep' | 'suhoor' | 'beforeFajr';
const WATER_WEIGHTS: Record<WaterSlotKind, number> = {
  iftar: 2,
  afterIftar: 2,
  evening: 2,
  midnight: 2,
  beforeSleep: 1,
  suhoor: 2,
  beforeFajr: 1,
};
/** The slots between the iftar and the suhoor: these get a reminder. */
export const REMINDED_WATER_SLOTS: readonly WaterSlotKind[] = ['afterIftar', 'evening', 'midnight', 'beforeSleep'];

export interface MealSlot {
  kind: RamadanMeal;
  /** Minutes after midnight of the fasting day; past 1440 is the next morning. */
  atMin: number;
  kcal: number | null;
  proteinG: number | null;
}

export interface WaterSlot {
  kind: WaterSlotKind;
  atMin: number;
  ml: number | null;
}

export interface RamadanNight {
  /** 1 for the first fast; null for a fast outside Ramadan (the mode on by hand). */
  dayNumber: number | null;
  maghribMin: number;
  /** Next morning's Fajr, minutes after midnight of the fasting day (so > 1440). */
  fajrMin: number;
  /** From Maghrib to Fajr. */
  windowMin: number;
  meals: MealSlot[];
  water: WaterSlot[];
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/**
 * The day's protein over the meals by their shares, the suhoor raised to its
 * minimum (taken from the others in proportion), never past the day's total.
 */
function proteinSplit(kinds: RamadanMeal[], shares: MealShares, totalG: number | null, suhoorMinG: number): Record<RamadanMeal, number | null> {
  const out: Record<RamadanMeal, number | null> = { iftar: null, midnight: null, suhoor: null };
  const hasSuhoor = kinds.includes('suhoor');
  if (totalG === null) {
    // No day's target yet: the suhoor's floor still holds.
    if (hasSuhoor) out.suhoor = suhoorMinG;
    return out;
  }
  const share = kinds.reduce((s, k) => s + shares[k], 0);
  for (const k of kinds) out[k] = (totalG * shares[k]) / share;
  const suhoor = out.suhoor ?? 0;
  if (hasSuhoor && suhoor < suhoorMinG) {
    const raised = Math.min(suhoorMinG, totalG);
    const others = kinds.filter((k) => k !== 'suhoor');
    const rest = others.reduce((s, k) => s + shares[k], 0);
    for (const k of others) out[k] = ((totalG - raised) * shares[k]) / rest;
    out.suhoor = raised;
  }
  for (const k of kinds) out[k] = Math.round(out[k] ?? 0);
  return out;
}

/**
 * The night after a day of fasting: the day's calories and protein over the
 * iftar at Maghrib, a meal halfway through the night, and the suhoor 45
 * minutes before Fajr, by the shares set (40/25/35 by default), the suhoor's
 * protein at least its minimum; the night's water spread from the iftar to
 * just before Fajr. The last night (Eid comes next) has no suhoor, its share
 * goes to the other two. Numbers are null when the day's target or water
 * isn't known.
 */
export function ramadanNight(input: {
  dayNumber: number | null;
  lastDay: boolean;
  /** Maghrib on the fasting day and Fajr the next morning, each in minutes after its own midnight. */
  maghribMin: number;
  nextFajrMin: number;
  targetKcal: number | null;
  proteinG: number | null;
  waterMl: number | null;
  shares?: MealShares;
  suhoorProteinMinG?: number;
}): RamadanNight {
  const shares = normalShares(input.shares ?? RAMADAN.shares);
  const maghrib = input.maghribMin;
  const fajr = 24 * 60 + input.nextFajrMin;
  const suhoor = roundTo(fajr - RAMADAN.suhoorBeforeFajrMin, 5);
  const midnight = roundTo((maghrib + suhoor) / 2, RAMADAN.roundMin);

  const kinds: RamadanMeal[] = input.lastDay ? ['iftar', 'midnight'] : [...RAMADAN_MEALS];
  const kcalShare = kinds.reduce((s, k) => s + shares[k], 0);
  const protein = proteinSplit(kinds, shares, input.proteinG, input.suhoorProteinMinG ?? RAMADAN.suhoorProteinMinG);
  const at: Record<RamadanMeal, number> = { iftar: maghrib, midnight, suhoor };
  const meals = kinds.map((kind) => ({
    kind,
    atMin: at[kind],
    kcal: input.targetKcal === null ? null : roundTo((input.targetKcal * shares[kind]) / kcalShare, 10),
    proteinG: protein[kind],
  }));
  const slots: { kind: WaterSlotKind; atMin: number }[] = [
    { kind: 'iftar', atMin: maghrib },
    { kind: 'afterIftar', atMin: maghrib + 60 },
    { kind: 'evening', atMin: maghrib + 150 },
    { kind: 'midnight', atMin: midnight },
    { kind: 'beforeSleep', atMin: midnight + 60 },
    ...(input.lastDay
      ? []
      : [
          { kind: 'suhoor' as const, atMin: suhoor },
          { kind: 'beforeFajr' as const, atMin: fajr - 10 },
        ]),
  ];
  // Short summer nights: a slot that runs into the next one is dropped.
  const kept = slots.filter((s, i) => i === 0 || s.atMin - (slots[i - 1]?.atMin ?? 0) >= 30);
  const weight = kept.reduce((s, k) => s + WATER_WEIGHTS[k.kind], 0);
  const water = kept.map((s) => ({
    ...s,
    ml: input.waterMl === null ? null : roundTo((input.waterMl * WATER_WEIGHTS[s.kind]) / weight, 50),
  }));

  return { dayNumber: input.dayNumber, maghribMin: maghrib, fajrMin: fajr, windowMin: fajr - maghrib, meals, water };
}
