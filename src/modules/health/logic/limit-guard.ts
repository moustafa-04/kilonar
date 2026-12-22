import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { BowelState, UnreliableReason, WaistState } from '../types';

import type { Deviation } from './fluctuation';
import type { Arrival } from './forecast';
import { BEFORE_BATHROOM_WORTH } from './rules';
import { saltyDayBehind, SODIUM_RISE_KG, usualSodium } from './sodium';

/**
 * Every threshold behind the body-fat limit and goal-weight alerts, in one place.
 * One salty or bloated morning must never move a phase.
 */
export const LIMIT_RULES = {
  /** Yesterday's sodium at this many times the usual (+40%): today's weight and waist are left out. */
  saltShare: 1.4,
  /** The limit must hold on the clean numbers this many days in a row before the alert to move on. */
  persistDays: 5,
  /** The waist judged: the average of the last this-many clean measurements… */
  cleanWaists: 3,
  /** …and an alert needs that many clean ones within these last days; otherwise "not enough data". */
  cleanWindowDays: 10,
  /** A waist measured without saying relaxed or bloated (all the older ones) counts this much of one. */
  unmarkedWeight: 0.5,
  /** At the clean pace, the limit this close earns the gentle heads-up. */
  nearDays: 21,
  /** How far back a streak is counted, for "for N days". */
  maxStreakDays: 60,
};
export type LimitRules = typeof LIMIT_RULES;

/** Why a reading is left out of the limit checks. */
export type ExclusionReason = 'salt' | 'bloated' | 'unreliable';

/**
 * Mornings the salt of the day before pushed up: the day before held at least
 * 1.4× the usual sodium, or the fluctuation guard put that morning's rise down
 * to a salty day (see saltyDayBehind).
 */
export function saltDays(
  sodiumByDate: ReadonlyMap<IsoDate, number>,
  deviations: readonly Pick<Deviation, 'date' | 'residualKg'>[],
  rules: LimitRules = LIMIT_RULES,
): Set<IsoDate> {
  const days = new Set<IsoDate>();
  for (const [date, mg] of sodiumByDate) {
    const usual = usualSodium(sodiumByDate, date);
    if (usual !== null && usual > 0 && mg >= usual * rules.saltShare) days.add(addDays(date, 1));
  }
  for (const d of deviations) {
    if (d.residualKg >= SODIUM_RISE_KG && saltyDayBehind(d.date, sodiumByDate)) days.add(d.date);
  }
  return days;
}

/** The reasons a reading on `date` is left out; empty when it counts. */
export function exclusionOf(
  date: IsoDate,
  salt: ReadonlySet<IsoDate>,
  unreliable: ReadonlyMap<IsoDate, readonly UnreliableReason[]>,
  waistState?: WaistState | null,
): ExclusionReason[] {
  const reasons: ExclusionReason[] = [];
  if (salt.has(date)) reasons.push('salt');
  if (waistState === 'bloated') reasons.push('bloated');
  if ((unreliable.get(date)?.length ?? 0) > 0) reasons.push('unreliable');
  return reasons;
}

export interface WaistReading {
  date: IsoDate;
  cm: number;
  state: WaistState | null;
  /** Before or after the bathroom; null is unknown. */
  bowel?: BowelState | null;
}

export interface CleanWaist {
  /** The weighted average of the last 3 clean measurements up to the day. */
  cm: number;
  /** The weighted middle of their dates: the day the average stands for (the pace runs from there). */
  date: IsoDate;
  /** How many measurements went into it. */
  count: number;
  /** Clean measurements in the last 10 days, an unmarked one or one before the bathroom counting half. */
  recentWorth: number;
  /** Enough of them for an alert. */
  enough: boolean;
}

/**
 * After the bathroom a waist counts in full, before it half. When that is
 * unknown, a relaxed belly counts in full and an unmarked one half. Never
 * halved twice, and a bloated one isn't here at all.
 */
function worthOf(w: WaistReading, rules: LimitRules): number {
  if (w.bowel === 'after') return 1;
  if (w.bowel === 'before') return BEFORE_BATHROOM_WORTH;
  return w.state === 'relaxed' ? 1 : rules.unmarkedWeight;
}

/**
 * The waist the limit is judged on, as of `date`: the last 3 clean measurements
 * (see worthOf for how much each counts). `clean` holds only measurements
 * that weren't left out. Null before the first one.
 */
export function cleanWaistOn(clean: readonly WaistReading[], date: IsoDate, rules: LimitRules = LIMIT_RULES): CleanWaist | null {
  const upTo = clean.filter((w) => w.date <= date).sort((a, b) => (a.date < b.date ? -1 : 1));
  const used = upTo.slice(-rules.cleanWaists);
  if (used.length === 0) return null;

  const total = used.reduce((s, w) => s + worthOf(w, rules), 0);
  const cm = used.reduce((s, w) => s + w.cm * worthOf(w, rules), 0) / total;
  const offset = used.reduce((s, w) => s + daysBetween(date, w.date) * worthOf(w, rules), 0) / total;
  const windowFrom = addDays(date, -(rules.cleanWindowDays - 1));
  const recentWorth = upTo.filter((w) => w.date >= windowFrom).reduce((s, w) => s + worthOf(w, rules), 0);
  return { cm, date: addDays(date, Math.round(offset)), count: used.length, recentWorth, enough: recentWorth >= rules.cleanWaists };
}

/** Days in a row, ending on `date`, that `holds` is true; at most `max`. */
export function streakThrough(date: IsoDate, holds: (day: IsoDate) => boolean, max: number = LIMIT_RULES.maxStreakDays): number {
  let days = 0;
  while (days < max && holds(addDays(date, -days))) days++;
  return days;
}

/**
 * - clear: not at the limit and not heading there within 3 weeks;
 * - held: the phase was kept on by hand past today: no alert, the numbers still shown;
 * - insufficient: close, but under 3 clean waist measurements in 10 days to tell;
 * - near: heading there, or at it for under 5 days in a row: keep measuring clean;
 * - confirmed: at it on the clean numbers 5 days in a row: time for the next phase.
 */
export type LimitStatus = 'clear' | 'held' | 'insufficient' | 'near' | 'confirmed';

export function limitStatus(input: {
  /** Days in a row, through today, the clean numbers have been at or past the limit. */
  streakDays: number;
  /** The clean forecast's arrival. */
  arrival: Arrival | null;
  /** Enough clean data to raise an alert. */
  enough: boolean;
  /** The phase is kept on by hand until then. */
  holdUntil: IsoDate | null;
  date: IsoDate;
  rules?: LimitRules;
}): LimitStatus {
  const { streakDays, arrival, enough, holdUntil, date, rules = LIMIT_RULES } = input;
  const soon = arrival?.kind === 'on' && daysBetween(date, arrival.date) <= rules.nearDays;
  if (streakDays === 0 && !soon) return 'clear';
  if (holdUntil !== null && holdUntil >= date) return 'held';
  if (!enough) return 'insufficient';
  return streakDays >= rules.persistDays ? 'confirmed' : 'near';
}
