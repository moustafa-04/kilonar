import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { BowelState, Consistency, DigestionDay } from '../types';

import { DIGESTION_RULES, type DigestionRules } from './rules';

/**
 * What the day's bathroom log says about its weight and waist. A visit before
 * the weigh-in means they were taken after it, and the other way round; no
 * visit at all means they were taken before one. No answer stays unknown.
 */
export function bowelStateOf(day: Pick<DigestionDay, 'bowel' | 'visit'>): BowelState | null {
  if (day.bowel === false) return 'before';
  if (day.bowel === null || day.visit === null) return null;
  return day.visit === 'beforeWeighing' ? 'after' : 'before';
}

export interface BathroomGap {
  days: number;
  from: IsoDate;
  to: IsoDate;
}

export interface BathroomStats {
  from: IsoDate;
  to: IsoDate;
  /** The last 7 days: visits out of the days with an answer. */
  week: { visits: number; answered: number };
  /** The whole window, the same way. Days without an answer are in neither. */
  visits: number;
  answered: number;
  /** Visits per 7 answered days; null under a week of answers. */
  perWeek: number | null;
  /** The longest run of days answered "no" in a row. An unanswered day ends a run: it isn't a "no". */
  longestGap: BathroomGap | null;
  bloatAvg: number | null;
  bloatDays: number;
  bloatMax: number | null;
  /** Days at or above the "high" score. */
  highBloatDays: number;
  consistency: Record<Consistency, number>;
  complete: { yes: number; no: number };
}

/** The bathroom and bloating over the last 30 days up to `to`. */
export function bathroomStats(days: readonly DigestionDay[], to: IsoDate, rules: DigestionRules = DIGESTION_RULES): BathroomStats {
  const from = addDays(to, -rules.summaryDays + 1);
  const weekFrom = addDays(to, -6);
  const inWindow = days.filter((d) => d.date >= from && d.date <= to).sort((a, b) => (a.date < b.date ? -1 : 1));
  const answered = inWindow.filter((d) => d.bowel !== null);
  const visits = answered.filter((d) => d.bowel === true);
  const thisWeek = answered.filter((d) => d.date >= weekFrom);

  const gaps: BathroomGap[] = [];
  for (const d of answered) {
    if (d.bowel) continue;
    const last = gaps.at(-1);
    if (last && daysBetween(last.to, d.date) === 1) {
      last.to = d.date;
      last.days++;
    } else {
      gaps.push({ days: 1, from: d.date, to: d.date });
    }
  }

  const scores = inWindow.flatMap((d) => (d.bloat === null ? [] : [d.bloat]));
  const consistency: Record<Consistency, number> = { hard: 0, normal: 0, soft: 0 };
  for (const d of inWindow) if (d.consistency) consistency[d.consistency]++;

  return {
    from,
    to,
    week: { visits: thisWeek.filter((d) => d.bowel).length, answered: thisWeek.length },
    visits: visits.length,
    answered: answered.length,
    perWeek: answered.length >= rules.minAnsweredDays ? (visits.length / answered.length) * 7 : null,
    longestGap: gaps.reduce<BathroomGap | null>((best, g) => (best === null || g.days > best.days ? g : best), null),
    bloatAvg: scores.length > 0 ? scores.reduce((s, v) => s + v, 0) / scores.length : null,
    bloatDays: scores.length,
    bloatMax: scores.length > 0 ? Math.max(...scores) : null,
    highBloatDays: scores.filter((v) => v >= rules.highBloat).length,
    consistency,
    complete: { yes: inWindow.filter((d) => d.complete === true).length, no: inWindow.filter((d) => d.complete === false).length },
  };
}
