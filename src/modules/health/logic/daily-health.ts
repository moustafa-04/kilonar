import { type IsoDate, toIsoDate } from '@/core/dates';

export interface DayNutrition {
  date: IsoDate;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Only if the food app shares it. */
  sodiumMg?: number | null;
}

export interface DayValue {
  date: IsoDate;
  value: number;
}

export interface SleepSessionData {
  /** ISO instants. */
  startTime: string;
  endTime: string;
  stages?: readonly { startTime: string; endTime: string; stage: number }[];
}

export interface SleepNight {
  /** The local day the sleep ended on (the day you woke up). */
  date: IsoDate;
  minutes: number;
  start: string;
  end: string;
}

// Health Connect stage codes that are not sleep: AWAKE, OUT_OF_BED, AWAKE_IN_BED.
const NOT_ASLEEP = new Set([1, 3, 7]);

function minutesBetween(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / 60_000;
}

/** Session length minus the stages marked awake or out of bed. */
export function asleepMinutes(session: SleepSessionData): number {
  const total = minutesBetween(session.startTime, session.endTime);
  const awake = (session.stages ?? [])
    .filter((s) => NOT_ASLEEP.has(s.stage))
    .reduce((sum, s) => sum + minutesBetween(s.startTime, s.endTime), 0);
  return Math.max(0, Math.round(total - awake));
}

/** Pieces of sleep this close to the main one are the same night (woke up briefly, slept again). */
const SAME_NIGHT_GAP_MIN = 90;

/**
 * The main sleep's window: the longest session, joined with sessions that
 * continue it after a short wake-up. A nap hours later stays outside, so
 * it never moves the bedtime or wake-up time.
 */
function mainWindow(sessions: readonly SleepSessionData[]): { start: number; end: number } {
  const spans = sessions.map((s) => ({ start: Date.parse(s.startTime), end: Date.parse(s.endTime) }));
  const longest = spans.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  const window = { ...longest };
  const gap = SAME_NIGHT_GAP_MIN * 60_000;
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of spans) {
      if (s.end < window.start - gap || s.start > window.end + gap) continue;
      if (s.start < window.start || s.end > window.end) {
        window.start = Math.min(window.start, s.start);
        window.end = Math.max(window.end, s.end);
        grew = true;
      }
    }
  }
  return window;
}

/**
 * One entry per wake-up day: a night from 23:30 to 07:00 counts for the
 * morning it ends. Naps ending the same day add to the minutes, but the
 * start and end are those of the main sleep.
 */
export function sleepByWakeDay(sessions: readonly SleepSessionData[]): SleepNight[] {
  const byDate = new Map<IsoDate, SleepSessionData[]>();
  for (const session of sessions) {
    const date = toIsoDate(new Date(session.endTime));
    byDate.set(date, [...(byDate.get(date) ?? []), session]);
  }
  return [...byDate.entries()]
    .map(([date, list]) => {
      const { start, end } = mainWindow(list);
      return {
        date,
        minutes: list.reduce((sum, s) => sum + asleepMinutes(s), 0),
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
      };
    })
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Resting heart rate estimated from heart-rate samples taken during sleep,
 * for watches that don't write RestingHeartRate records: the average of the
 * lowest 10% of plausible samples. Null with too few samples.
 */
export function restingHrFromSamples(bpms: readonly number[], minSamples = 5): number | null {
  const plausible = bpms.filter((b) => b >= 30 && b <= 220).sort((a, b) => a - b);
  if (plausible.length < minSamples) return null;
  const lowest = plausible.slice(0, Math.max(minSamples, Math.ceil(plausible.length * 0.1)));
  return lowest.reduce((sum, b) => sum + b, 0) / lowest.length;
}
