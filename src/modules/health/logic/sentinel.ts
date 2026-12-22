import { addDays, type IsoDate } from '@/core/dates';

/** One day's resting heart rate and the night's sleep before it (sleep counts toward the day you wake up). */
export interface SentinelDay {
  date: IsoDate;
  restingHr: number | null;
  sleepMin: number | null;
}

export const SENTINEL = {
  /** The personal normal is the average of the 14 days before. */
  baselineDays: 14,
  /** Days of resting HR before a normal means anything. */
  minHistoryDays: 14,
  /** Within this many bpm above the normal: fine. */
  rhrOk: 2,
  /** From here a day is strained; this high two days running is a warning. */
  rhrStrained: 3,
  rhrHigh: 5,
  /** Sleep this much under the normal two nights running is strain. */
  shortSleepMin: 60,
} as const;

export type SentinelLevel = 'calm' | 'strained' | 'alarm';
export type SentinelCause = 'rhr' | 'sleep' | 'both';
/** What a calm verdict rests on: both readings, one of them a single short night, or the heart rate alone (yesterday's while last night isn't in). */
export type CalmBasis = 'both' | 'shortNight' | 'heart' | 'yesterday';

export interface SentinelDayStatus {
  date: IsoDate;
  restingHr: number | null;
  sleepMin: number | null;
  /** Against the 14 days before; whole bpm. */
  rhrDelta: number | null;
  sleepDeltaMin: number | null;
}

export type Sentinel =
  | {
      ok: true;
      level: SentinelLevel;
      /** What raised it; null when calm. */
      cause: SentinelCause | null;
      /** What a calm verdict can claim; null when it isn't calm. */
      calm: CalmBasis | null;
      today: SentinelDayStatus;
      /** Today's resting HR isn't in yet: the one in `today` is yesterday's. */
      yesterday: boolean;
      baseline: { restingHr: number; sleepMin: number | null };
      /** The last 14 days, oldest first, for the small charts. */
      rhrSeries: number[];
      sleepSeries: number[];
    }
  /** Days of resting HR still missing before a normal means anything; 0 when nothing came in yesterday or today to judge. */
  | { ok: false; needDays: number };

const mean = (values: readonly number[]) => (values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null);

/** The average resting HR and sleep of the 14 days before `date`; null where none came in. */
function baselineBefore(byDate: ReadonlyMap<IsoDate, SentinelDay>, date: IsoDate): { restingHr: number | null; sleepMin: number | null } {
  const window: SentinelDay[] = [];
  for (let d = addDays(date, -SENTINEL.baselineDays); d < date; d = addDays(d, 1)) {
    const day = byDate.get(d);
    if (day) window.push(day);
  }
  return {
    restingHr: mean(window.flatMap((d) => (d.restingHr === null ? [] : [d.restingHr]))),
    sleepMin: mean(window.flatMap((d) => (d.sleepMin === null ? [] : [d.sleepMin]))),
  };
}

function statusOn(byDate: ReadonlyMap<IsoDate, SentinelDay>, date: IsoDate): SentinelDayStatus {
  const { restingHr: rhrBase, sleepMin: sleepBase } = baselineBefore(byDate, date);
  const day = byDate.get(date);
  const restingHr = day?.restingHr ?? null;
  const sleepMin = day?.sleepMin ?? null;
  return {
    date,
    restingHr,
    sleepMin,
    rhrDelta: restingHr !== null && rhrBase !== null ? Math.round(restingHr - rhrBase) : null,
    sleepDeltaMin: sleepMin !== null && sleepBase !== null ? sleepMin - sleepBase : null,
  };
}

/**
 * Early signs of a tired nervous system: today's resting HR and last
 * night's sleep against the average of the 14 days before.
 * - Alarm: resting HR 5+ above normal two days running, or raised (3+) with a short night (1 h+ under).
 * - Strained: resting HR 3–4 above, a single day 5+ above, or two short nights running.
 * - Calm otherwise.
 * When today's resting HR isn't in yet, yesterday's stands in. Without
 * either there is no verdict, except for two short nights running.
 */
export function sentinel(days: readonly SentinelDay[], date: IsoDate): Sentinel {
  const byDate = new Map(days.filter((d) => d.date <= date).map((d) => [d.date, d]));
  const history = [...byDate.values()].filter((d) => d.date < date && d.restingHr !== null).length;
  if (history < SENTINEL.minHistoryDays) return { ok: false, needDays: SENTINEL.minHistoryDays - history };

  const todayRaw = statusOn(byDate, date);
  const day = todayRaw.restingHr === null ? addDays(date, -1) : date;
  const today = day === date ? todayRaw : { ...statusOn(byDate, day), sleepMin: todayRaw.sleepMin, sleepDeltaMin: todayRaw.sleepDeltaMin };
  const before = statusOn(byDate, addDays(day, -1));
  const nightBefore = statusOn(byDate, addDays(date, -1));

  const rhr = today.rhrDelta ?? 0;
  const shortTonight = (today.sleepDeltaMin ?? 0) <= -SENTINEL.shortSleepMin;
  const shortTwice = shortTonight && (nightBefore.sleepDeltaMin ?? 0) <= -SENTINEL.shortSleepMin;
  const highTwice = rhr >= SENTINEL.rhrHigh && (before.rhrDelta ?? 0) >= SENTINEL.rhrHigh;
  const raised = rhr >= SENTINEL.rhrStrained;

  let level: SentinelLevel = 'calm';
  let cause: SentinelCause | null = null;
  if (highTwice || (raised && shortTonight)) {
    level = 'alarm';
    cause = raised && shortTonight ? 'both' : 'rhr';
  } else if (raised || shortTwice) {
    level = 'strained';
    cause = raised && shortTwice ? 'both' : raised ? 'rhr' : 'sleep';
  }

  // A watch in a drawer is not a rested body.
  if (level === 'calm' && today.rhrDelta === null) return { ok: false, needDays: 0 };

  const base = baselineBefore(byDate, date);
  const series = (key: 'restingHr' | 'sleepMin') => {
    const values: number[] = [];
    for (let d = addDays(date, -(SENTINEL.baselineDays - 1)); d <= date; d = addDays(d, 1)) {
      const v = byDate.get(d)?.[key];
      if (v != null) values.push(v);
    }
    return values;
  };
  return {
    ok: true,
    level,
    cause,
    calm: level !== 'calm' ? null : today.sleepDeltaMin === null ? (day === date ? 'heart' : 'yesterday') : shortTonight ? 'shortNight' : 'both',
    today,
    yesterday: day !== date,
    baseline: { restingHr: base.restingHr ?? 0, sleepMin: base.sleepMin },
    rhrSeries: series('restingHr'),
    sleepSeries: series('sleepMin'),
  };
}

