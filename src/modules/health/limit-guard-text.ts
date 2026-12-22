import { daysBetween, type IsoDate } from '@/core/dates';
import { formatDecimal, formatNumber, formatShortDate, listText } from '@/core/i18n/format';

import type { LimitGuard } from './forecast-overview';
import { type ExclusionReason, LIMIT_RULES } from './logic/limit-guard';
import { healthText } from './strings';

const g = healthText.forecast.guard;

/** Clean waist measurements in the window, an unmarked one counting half: "2" or "2.5". */
export const formatWorth = (worth: number) => formatDecimal(worth, 0, 1);

/** Reasons a reading was left out, with the day's own reasons when it was marked unreliable. */
export function exclusionText(reasons: readonly ExclusionReason[], guard: Pick<LimitGuard, 'todayUnreliable'>, isToday: boolean): string {
  return listText(
    reasons.map((r) => {
      if (r !== 'unreliable' || !isToday || guard.todayUnreliable.length === 0) return g.reasons[r];
      return `${g.reasons.unreliable} (${listText(guard.todayUnreliable.map((u) => healthText.unreliable.reasons[u]))})`;
    }),
  );
}

/** What the limit checks stand on: the clean trend weight and the clean waist average. */
export function guardBasis(guard: LimitGuard, withWaist: boolean): string {
  const parts = [g.trend(formatNumber(guard.trendKg, 1))];
  if (withWaist) {
    parts.push(guard.waist ? g.waist(formatNumber(guard.waist.cm, 1), guard.waist.count) : g.noWaist);
  }
  return listText(parts);
}

/** Today's readings left out, and why; null when everything of today counts. */
export function excludedTodayText(guard: LimitGuard, date: IsoDate): string | null {
  const reasons = new Set<ExclusionReason>(guard.todayWeight);
  if (guard.excludedWaist?.date === date) guard.excludedWaist.reasons.forEach((r) => reasons.add(r));
  return reasons.size === 0 ? null : g.excludedToday(exclusionText([...reasons], guard, true));
}

/** The latest waist left out, when it's recent and not today's (today's is in excludedTodayText). */
export function excludedWaistText(guard: LimitGuard, date: IsoDate): string | null {
  const w = guard.excludedWaist;
  if (!w || w.date === date || daysBetween(w.date, date) >= LIMIT_RULES.cleanWindowDays) return null;
  return g.excludedWaist(formatShortDate(w.date), formatNumber(w.cm, 1), exclusionText(w.reasons, guard, false));
}
