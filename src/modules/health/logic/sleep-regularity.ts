import { addDays, type IsoDate } from '@/core/dates';

/** One night's bedtime and wake-up time, both in minutes after 18:00 local (so midnight doesn't wrap). */
export interface NightTimes {
  /** The day you woke up. */
  date: IsoDate;
  bedMin: number;
  wakeMin: number;
}

/** Local clock time of an ISO instant as minutes after 18:00: 23:30 → 330, 01:00 → 420, 08:00 → 840. */
export function minutesAfter18(instant: string): number {
  const d = new Date(instant);
  return (((d.getHours() - 18 + 24) % 24) * 60 + d.getMinutes()) % (24 * 60);
}

export const REGULARITY_NIGHTS = 7;
/** Nights (of the last 7) that need both times. */
const MIN_NIGHTS = 5;
/** Spread (SD, minutes) that still scores 100, and how many points each further minute costs. */
const PERFECT_SD_MIN = 15;
const POINTS_PER_MIN = 50 / 45;
/** A night this far from your usual time is "off schedule". */
export const OFF_SCHEDULE_MIN = 30;

export function regularityScore(spreadMin: number): number {
  return Math.round(Math.min(100, Math.max(0, 100 - (spreadMin - PERFECT_SD_MIN) * POINTS_PER_MIN)));
}

export type RegularityLevel = 'regular' | 'fair' | 'irregular';

export const regularityLevel = (score: number): RegularityLevel =>
  score >= 80 ? 'regular' : score >= 60 ? 'fair' : 'irregular';

function sd(values: readonly number[]): number {
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  return Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export interface WeekRegularity {
  /** 0–100: 100 = bed and wake-up within about ±15 min every night. */
  score: number;
  nights: number;
  bedSdMin: number;
  wakeSdMin: number;
  /** Your usual times this week (medians), minutes after 18:00. */
  usualBed: number;
  usualWake: number;
  /** The night furthest from your usual times, when ≥ 30 min off. */
  worst: (NightTimes & { offMin: number }) | null;
}

const inRange = (nights: readonly NightTimes[], from: IsoDate, to: IsoDate) =>
  nights.filter((n) => n.date >= from && n.date <= to);

/**
 * How steady your bedtime and wake-up time were over the 7 nights ending
 * `end`: the quadratic mean of their standard deviations (so a big swing in
 * either one counts), mapped to 0–100
 * (±15 min → 100, ±60 min → 50, ±105 min → 0). Null with under 5 nights.
 */
export function weekRegularity(nights: readonly NightTimes[], end: IsoDate): WeekRegularity | null {
  const week = inRange(nights, addDays(end, -(REGULARITY_NIGHTS - 1)), end);
  if (week.length < MIN_NIGHTS) return null;
  const bedSdMin = sd(week.map((n) => n.bedMin));
  const wakeSdMin = sd(week.map((n) => n.wakeMin));
  const usualBed = median(week.map((n) => n.bedMin));
  const usualWake = median(week.map((n) => n.wakeMin));
  const off = week.map((n) => ({ ...n, offMin: Math.max(Math.abs(n.bedMin - usualBed), Math.abs(n.wakeMin - usualWake)) }));
  const worst = off.reduce<(typeof off)[number] | null>((w, n) => (w === null || n.offMin > w.offMin ? n : w), null);
  return {
    score: regularityScore(Math.sqrt((bedSdMin ** 2 + wakeSdMin ** 2) / 2)),
    nights: week.length,
    bedSdMin,
    wakeSdMin,
    usualBed,
    usualWake,
    worst: worst && worst.offMin >= OFF_SCHEDULE_MIN ? worst : null,
  };
}

/** The month's regularity: the average of its whole weeks, counted back from `to`. Null without one. */
export function monthRegularity(
  nights: readonly NightTimes[],
  from: IsoDate,
  to: IsoDate,
): { score: number; weeks: number } | null {
  const scores: number[] = [];
  for (let end = to; addDays(end, -(REGULARITY_NIGHTS - 1)) >= from; end = addDays(end, -REGULARITY_NIGHTS)) {
    const week = weekRegularity(nights, end);
    if (week) scores.push(week.score);
  }
  if (scores.length === 0) return null;
  return { score: Math.round(scores.reduce((s, v) => s + v, 0) / scores.length), weeks: scores.length };
}

/** Wind down this long before your usual bedtime. */
export const BEDTIME_LEAD_MIN = 30;

/** Clock time of the bedtime reminder, rounded to 5 minutes. */
export function bedtimeReminderTime(usualBedMinAfter18: number): { hour: number; minute: number } {
  const total = (18 * 60 + usualBedMinAfter18 - BEDTIME_LEAD_MIN + 24 * 60) % (24 * 60);
  const rounded = (Math.round(total / 5) * 5) % (24 * 60);
  return { hour: Math.floor(rounded / 60), minute: rounded % 60 };
}

export interface RegularityRecovery {
  /** Mean recovery the morning after a night within ±30 min of your usual bedtime. */
  onSchedule: number;
  offSchedule: number;
  nOn: number;
  nOff: number;
}

const LOOKBACK_NIGHTS = 60;
/** Each night's "usual" bedtime is the median of the 14 before it. */
const USUAL_FROM_NIGHTS = 14;
const MIN_USUAL_NIGHTS = 5;
const MIN_GROUP = 5;

/**
 * Over the last 60 nights: recovery after nights near your usual bedtime
 * vs nights off it. Null until each side has 5 nights.
 */
export function recoveryByRegularity(
  nights: readonly NightTimes[],
  recovery: ReadonlyMap<IsoDate, number>,
  end: IsoDate,
): RegularityRecovery | null {
  const on: number[] = [];
  const off: number[] = [];
  for (const n of inRange(nights, addDays(end, -(LOOKBACK_NIGHTS - 1)), end)) {
    const score = recovery.get(n.date);
    if (score === undefined) continue;
    const before = inRange(nights, addDays(n.date, -USUAL_FROM_NIGHTS), addDays(n.date, -1));
    if (before.length < MIN_USUAL_NIGHTS) continue;
    const usual = median(before.map((b) => b.bedMin));
    (Math.abs(n.bedMin - usual) <= OFF_SCHEDULE_MIN ? on : off).push(score);
  }
  if (on.length < MIN_GROUP || off.length < MIN_GROUP) return null;
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  return { onSchedule: mean(on), offSchedule: mean(off), nOn: on.length, nOff: off.length };
}
