import type { ProgramType } from '../types';

/** Typical bands (% of body weight per week) used when picking a type. */
export const DEFAULT_RATES: Record<ProgramType, { low: number; high: number }> = {
  bulk: { low: 0.25, high: 0.5 },
  cut: { low: 0.5, high: 1 },
  maintain: { low: 0, high: 0.1 },
};

/** Weight after `weeks` at a steady % of body weight per week (compounding). */
export function projectWeight(fromKg: number, ratePctPerWeek: number, weeks: number): number {
  return fromKg * (1 + ratePctPerWeek / 100) ** weeks;
}

/** Weeks to go from `fromKg` to `goalKg` at a rate; null if the rate doesn't move toward the goal. */
export function weeksToReach(fromKg: number, goalKg: number, ratePctPerWeek: number): number | null {
  if (goalKg === fromKg) return 0;
  const factor = 1 + ratePctPerWeek / 100;
  if (factor <= 0 || factor === 1 || goalKg / fromKg <= 0) return null;
  const weeks = Math.log(goalKg / fromKg) / Math.log(factor);
  return weeks > 0 ? weeks : null;
}

/**
 * The program form asks for positive % magnitudes ("0.25 to 0.5");
 * stored rates are signed: + for a bulk, − for a cut, ± for maintenance.
 */
export function bandFromInput(type: ProgramType, low: number, high: number): { rateMinPct: number; rateMaxPct: number } {
  const a = Math.min(Math.abs(low), Math.abs(high));
  const b = Math.max(Math.abs(low), Math.abs(high));
  if (type === 'bulk') return { rateMinPct: a, rateMaxPct: b };
  if (type === 'cut') return { rateMinPct: -b, rateMaxPct: -a };
  return { rateMinPct: -b, rateMaxPct: b };
}

export function inputFromBand(type: ProgramType, rateMinPct: number, rateMaxPct: number): { low: number; high: number } {
  if (type === 'bulk') return { low: rateMinPct, high: rateMaxPct };
  if (type === 'cut') return { low: -rateMaxPct, high: -rateMinPct };
  return { low: 0, high: Math.max(Math.abs(rateMinPct), Math.abs(rateMaxPct)) };
}
