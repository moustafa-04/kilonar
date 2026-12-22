import type { IsoDate } from '@/core/dates';

/** One logged food, as much as the 80/20 view needs. */
export interface ParetoFood {
  date: IsoDate;
  name: string | null;
  kcal: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

/** One food over the period, all its entries added up. */
export interface FoodTotal {
  /** The spelling used most often. */
  name: string;
  /** Times it was logged. */
  count: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface PeriodTotals {
  kcal: number;
  proteinG: number;
  fatG: number;
  /** Days with at least one food. */
  days: number;
}

export type ParetoKind = 'fat' | 'protein' | 'kcal';

export interface ParetoRow {
  name: string;
  count: number;
  /** Grams (fat, protein) or kcal. */
  amount: number;
  /** Of the period's total of the same thing, 0–1. */
  share: number;
  /** Protein per 100 kcal (the protein ranking's key). */
  proteinPer100Kcal: number;
}

export const PARETO_TOP = 5;
/** A protein source must bring at least this much over the period, or a bite with a high ratio would top the list. */
export const MIN_PROTEIN_SOURCE_G = 15;
/** The cut the fat insight suggests for the top food. */
export const PORTION_CUT = 0.3;

/**
 * One key per food however it was typed: case, spacing, Arabic diacritics and
 * tatweel ignored. "Eggs, Whole" and "eggs,  whole" are the same food.
 */
export function foodKey(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Each named food's totals, and the period's totals (unnamed foods count there too). */
export function foodTotals(foods: readonly ParetoFood[]): { foods: FoodTotal[]; period: PeriodTotals } {
  const groups = new Map<string, FoodTotal & { spellings: Map<string, number> }>();
  const period: PeriodTotals = { kcal: 0, proteinG: 0, fatG: 0, days: new Set(foods.map((f) => f.date)).size };
  for (const f of foods) {
    period.kcal += f.kcal;
    period.proteinG += f.proteinG ?? 0;
    period.fatG += f.fatG ?? 0;
    const name = f.name?.trim();
    if (!name) continue;
    const key = foodKey(name);
    const group = groups.get(key) ?? { name, count: 0, kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, spellings: new Map() };
    group.count++;
    group.kcal += f.kcal;
    group.proteinG += f.proteinG ?? 0;
    group.carbsG += f.carbsG ?? 0;
    group.fatG += f.fatG ?? 0;
    group.spellings.set(name, (group.spellings.get(name) ?? 0) + 1);
    groups.set(key, group);
  }
  return {
    foods: [...groups.values()].map(({ spellings, ...total }) => ({
      ...total,
      name: [...spellings].sort((a, b) => b[1] - a[1])[0]?.[0] ?? total.name,
    })),
    period,
  };
}

/** The top foods for one view: most fat, most protein per calorie, most calories. */
export function paretoRanking(foods: readonly FoodTotal[], period: PeriodTotals, kind: ParetoKind, top = PARETO_TOP): ParetoRow[] {
  const per100 = (f: FoodTotal) => (f.kcal > 0 ? (f.proteinG * 100) / f.kcal : 0);
  const row = (f: FoodTotal, amount: number, total: number): ParetoRow => ({
    name: f.name,
    count: f.count,
    amount,
    share: total > 0 ? amount / total : 0,
    proteinPer100Kcal: per100(f),
  });
  if (kind === 'fat') {
    return foods
      .filter((f) => f.fatG > 0)
      .sort((a, b) => b.fatG - a.fatG)
      .slice(0, top)
      .map((f) => row(f, f.fatG, period.fatG));
  }
  if (kind === 'kcal') {
    return foods
      .filter((f) => f.kcal > 0)
      .sort((a, b) => b.kcal - a.kcal)
      .slice(0, top)
      .map((f) => row(f, f.kcal, period.kcal));
  }
  return foods
    .filter((f) => f.proteinG >= MIN_PROTEIN_SOURCE_G && f.kcal > 0)
    .sort((a, b) => per100(b) - per100(a))
    .slice(0, top)
    .map((f) => row(f, f.proteinG, period.proteinG));
}

/** Share of the period's total that the top 3 foods of a view make up, 0–1. */
export function topThreeShare(rows: readonly ParetoRow[]): number {
  return rows.slice(0, 3).reduce((sum, r) => sum + r.share, 0);
}

export interface FatCut {
  name: string;
  /** Fat saved per week by eating 30% less of it. */
  fatGPerWeek: number;
  /** The same calories as carbs. */
  carbsGPerWeek: number;
}

/** What cutting the top fat source by 30% saves in a week, and what those calories are worth as carbs. */
export function fatCut(top: ParetoRow | undefined, days: number): FatCut | null {
  if (!top || days <= 0) return null;
  const fatGPerWeek = (top.amount * PORTION_CUT * 7) / days;
  return { name: top.name, fatGPerWeek, carbsGPerWeek: (fatGPerWeek * 9) / 4 };
}
