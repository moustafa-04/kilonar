import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { Measurement, ProgramType } from '../types';

import { BEFORE_BATHROOM_WORTH } from './rules';
import { type TrendPoint, trendOn } from './trend';

export interface CompositionCheck {
  startDate: IsoDate;
  endDate: IsoDate;
  days: number;
  /** By the trend over those days, a waist taken before the bathroom pulling it half as hard. */
  waistChangeCm: number;
  /** Waist change scaled to 30 days. */
  waistCmPerMonth: number;
  /** Trend-weight change over the same days; null without weigh-ins then. */
  weightChangeKg: number | null;
  /** True during a bulk when the waist grows faster than the limit: likely too much fat gain. */
  warn: boolean;
  /**
   * Faster than the limit only because of one waist taken before the bathroom:
   * no warning and no calories cut until another measurement says the same.
   */
  unconfirmed: boolean;
}

const WINDOW_DAYS = 28;
const MIN_SPAN_DAYS = 14;

type Waist = Measurement & { waistCm: number };

const worth = (w: Waist) => (w.bowelState === 'before' ? BEFORE_BATHROOM_WORTH : 1);

/**
 * The waist's change per day over a stretch, null when it spans under 2 weeks.
 * When every reading counts the same it is simply the last against the first;
 * otherwise a line through all of them, each pulling by its worth.
 */
function slopeOf(waists: readonly Waist[]): number | null {
  const first = waists[0];
  const last = waists.at(-1);
  if (!first || !last) return null;
  const span = daysBetween(first.date, last.date);
  if (span < MIN_SPAN_DAYS) return null;
  if (waists.every((w) => worth(w) === worth(first))) return (last.waistCm - first.waistCm) / span;

  const points = waists.map((w) => ({ x: daysBetween(first.date, w.date), y: w.waistCm, w: worth(w) }));
  const total = points.reduce((s, p) => s + p.w, 0);
  const meanX = points.reduce((s, p) => s + p.w * p.x, 0) / total;
  const meanY = points.reduce((s, p) => s + p.w * p.y, 0) / total;
  const spread = points.reduce((s, p) => s + p.w * (p.x - meanX) ** 2, 0);
  return points.reduce((s, p) => s + p.w * (p.x - meanX) * (p.y - meanY), 0) / spread;
}

/**
 * Compares the waist with the trend weight over about the last 4 weeks:
 * from the latest waist measurement back to the one closest to 28 days
 * earlier (or the oldest one, if at least 2 weeks back).
 */
export function compositionCheck(
  measurements: readonly Measurement[],
  trend: readonly TrendPoint[],
  programType: ProgramType | null,
  waistMaxCmPerMonth: number,
): CompositionCheck | null {
  const waists = measurements
    .filter((m): m is Waist => m.waistCm !== null)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const end = waists.at(-1);
  if (!end) return null;

  const windowStart = addDays(end.date, -WINDOW_DAYS);
  const start = waists.filter((m) => m.date <= windowStart).at(-1) ?? waists[0];
  if (!start) return null;
  const days = daysBetween(start.date, end.date);
  const used = waists.filter((m) => m.date >= start.date);
  const perDay = slopeOf(used);
  if (perDay === null) return null;

  const waistCmPerMonth = perDay * 30;
  const tooFast = (slope: number | null) => slope !== null && slope * 30 > waistMaxCmPerMonth;
  // Without any one of the waists taken before the bathroom, is it still too fast?
  const unconfirmed =
    tooFast(perDay) && used.some((m, i) => i > 0 && m.bowelState === 'before' && !tooFast(slopeOf(used.filter((o) => o !== m))));
  const startKg = trendOn(trend, start.date);
  const endKg = trendOn(trend, end.date);

  return {
    startDate: start.date,
    endDate: end.date,
    days,
    waistChangeCm: perDay * days,
    waistCmPerMonth,
    weightChangeKg: startKg !== null && endKg !== null ? endKg - startKg : null,
    warn: programType === 'bulk' && tooFast(perDay) && !unconfirmed,
    unconfirmed: programType === 'bulk' && unconfirmed,
  };
}
