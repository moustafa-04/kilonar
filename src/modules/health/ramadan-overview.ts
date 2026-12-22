import { addDays, daysBetween, type IsoDate, monthOf, today as todayOf } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadPlannedWorkout } from '@/core/modules/active-modules';
import { loadFeatures } from '@/core/settings/core-settings';

import { loadDailyTarget } from './daily-target-overview';
import { type City, cityFor } from './logic/cities';
import { type PrayerPlace, prayerTimes } from './logic/prayer-times';
import { RAMADAN, REMINDED_WATER_SLOTS, type RamadanMode, type RamadanNight, ramadanNight, type WaterSlotKind } from './logic/ramadan';
import { ramadanAround, type RamadanDates } from './logic/ramadan-calendar';
import { getRamadanWater } from './repo/ramadan-water-repo';
import { healthSettings } from './settings';

export type RamadanStatus =
  /** Fasting is near or on, and no city is known for its times. */
  | { kind: 'noCity' }
  /** Within a week of the first fast. */
  | { kind: 'before'; daysUntil: number; start: IsoDate }
  /** The night before the first fast: only the suhoor matters. */
  | { kind: 'eve'; fajrMin: number }
  /** A night of Ramadan: the fasting day's iftar through the next morning's Fajr. */
  | {
      kind: 'on';
      night: RamadanNight;
      nightOf: IsoDate;
      /** Water counted so far tonight, against the night's target. */
      drunkMl: number;
      waterTargetMl: number;
      /** On a training day, the gym this long after the iftar; null on a rest day. */
      gymMin: number | null;
    };

export interface RamadanOverview {
  mode: RamadanMode;
  /** The city its times are for; null only while none is known. */
  city: City | null;
  status: RamadanStatus;
}

/** The phone's hours from UTC on that date (summer time included). */
export function utcOffsetOn(date: IsoDate): number {
  const { year, month, day } = monthOf(date);
  return -new Date(year, month - 1, day, 12).getTimezoneOffset() / 60;
}

type HealthSettings = Awaited<ReturnType<typeof healthSettings.load>>;
type RamadanSettings = Pick<
  HealthSettings,
  | 'prayerCity'
  | 'prayerMethod'
  | 'fajrOffsetMin'
  | 'maghribOffsetMin'
  | 'ramadanDates'
  | 'ramadanMode'
  | 'ramadanShares'
  | 'ramadanSuhoorProteinG'
>;

export function placeOn(settings: RamadanSettings, city: City, date: IsoDate): PrayerPlace {
  return {
    latitude: city.latitude,
    longitude: city.longitude,
    utcOffsetHours: utcOffsetOn(date),
    method: settings.prayerMethod ?? city.method,
    fajrOffsetMin: settings.fajrOffsetMin,
    maghribOffsetMin: settings.maghribOffsetMin,
  };
}

/** The dates set by hand while they last, else the calendar's. */
export function ramadanDatesFor(settings: RamadanSettings, date: IsoDate): RamadanDates | null {
  const own = settings.ramadanDates;
  return own && own.end >= addDays(date, -1) ? own : ramadanAround(date);
}

const minutesOf = (now: Date) => now.getHours() * 60 + now.getMinutes();

/**
 * Whether `date` is a fasting day under the mode: a day of Ramadan (its
 * number, and whether Eid is next), or with the mode on by hand any day.
 */
function fastOn(settings: RamadanSettings, date: IsoDate): { dayNumber: number | null; lastDay: boolean } | null {
  const mode = settings.ramadanMode;
  if (mode === 'off') return null;
  const dates = ramadanDatesFor(settings, date);
  if (dates && date >= dates.start && date <= dates.end) return { dayNumber: daysBetween(dates.start, date) + 1, lastDay: date === dates.end };
  return mode === 'on' ? { dayNumber: null, lastDay: false } : null;
}

/** A training day by the gym's schedule, or as picked by hand on the pre-gym card; none with the gym turned off. */
async function isTrainingDay(db: Db, settings: Pick<HealthSettings, 'preGymChoice'>, date: IsoDate): Promise<boolean> {
  if (!(await loadFeatures(db)).includes('gym')) return false;
  if (settings.preGymChoice?.date === date) return settings.preGymChoice.focus !== 'rest';
  return (await loadPlannedWorkout(db, date))?.trainingDay ?? false;
}

/** `date` at the current time of day: callers that are given a date (the brief, the reminders) stay on it. */
export function nowOn(date: IsoDate, clockNow: Date = new Date()): Date {
  const { year, month, day } = monthOf(date);
  return new Date(year, month - 1, day, clockNow.getHours(), clockNow.getMinutes());
}

/** The settings while Ramadan mode is on in both places: among the app's features, and by its own switch. */
async function activeSettings(db: Db): Promise<HealthSettings | null> {
  const [features, settings] = await Promise.all([loadFeatures(db), healthSettings.load(db)]);
  return features.includes('ramadan') && settings.ramadanMode !== 'off' ? settings : null;
}

/**
 * Ramadan mode for this moment: before Fajr, the night still belongs to
 * yesterday's fast (its suhoor is ahead). Null when the mode is off, or on
 * automatic with Ramadan more than a week away.
 */
export async function loadRamadan(db: Db, now: Date = new Date()): Promise<RamadanOverview | null> {
  const settings = await activeSettings(db);
  if (!settings) return null;
  const mode = settings.ramadanMode;
  const date = todayOf(now);
  const city = cityFor(settings.prayerCity);
  if (!city) {
    const near = fastOn(settings, date) ?? fastOn(settings, addDays(date, RAMADAN.previewDays));
    return near ? { mode, city, status: { kind: 'noCity' } } : null;
  }
  const fajrToday = prayerTimes(date, placeOn(settings, city, date)).fajrMin;
  const nightOf = minutesOf(now) < fajrToday ? addDays(date, -1) : date;
  const base = { mode, city };

  const fast = fastOn(settings, nightOf);
  if (fast) {
    const [target, drunkMl, training] = await Promise.all([
      loadDailyTarget(db, nightOf),
      getRamadanWater(db, nightOf),
      isTrainingDay(db, settings, nightOf),
    ]);
    const waterTargetMl = settings.ramadanWaterMl;
    const amounts = { targetKcal: target.balance?.targetKcal ?? null, proteinG: target.proteinMinG, waterMl: waterTargetMl };
    const night = nightPlan(settings, city, nightOf, fast, amounts);
    return {
      ...base,
      status: { kind: 'on', night, nightOf, drunkMl, waterTargetMl, gymMin: training ? night.maghribMin + settings.ramadanGymAfterMin : null },
    };
  }

  const dates = ramadanDatesFor(settings, date);
  if (!dates || nightOf > dates.end) return null;
  if (nightOf === addDays(dates.start, -1)) {
    return { ...base, status: { kind: 'eve', fajrMin: prayerTimes(dates.start, placeOn(settings, city, dates.start)).fajrMin } };
  }
  const daysUntil = daysBetween(date, dates.start);
  return daysUntil <= RAMADAN.previewDays ? { ...base, status: { kind: 'before', daysUntil, start: dates.start } } : null;
}

type Amounts = Pick<Parameters<typeof ramadanNight>[0], 'targetKcal' | 'proteinG' | 'waterMl'>;

/** The night after fasting day `nightOf`, with its own Maghrib and the next morning's Fajr. */
function nightPlan(
  settings: RamadanSettings,
  city: City,
  nightOf: IsoDate,
  fast: { dayNumber: number | null; lastDay: boolean },
  amounts: Amounts,
): RamadanNight {
  const next = addDays(nightOf, 1);
  return ramadanNight({
    ...fast,
    maghribMin: prayerTimes(nightOf, placeOn(settings, city, nightOf)).maghribMin,
    nextFajrMin: prayerTimes(next, placeOn(settings, city, next)).fajrMin,
    shares: settings.ramadanShares,
    suhoorProteinMinG: settings.ramadanSuhoorProteinG,
    ...amounts,
  });
}

/** A time `atMin` minutes after the local midnight of `from` (past 1440 is the next day). */
function at(from: IsoDate, atMin: number) {
  const date = addDays(from, Math.floor(atMin / 1440));
  const { year, month, day } = monthOf(date);
  const minutes = atMin % 1440;
  const hour = Math.floor(minutes / 60);
  return { date, hour, minute: minutes % 60, instant: new Date(year, month - 1, day, hour, minutes % 60) };
}

export interface WaterReminder {
  kind: WaterSlotKind;
  date: IsoDate;
  hour: number;
  minute: number;
  ml: number | null;
}

/**
 * The next time of each water slot between the iftar and the suhoor: tonight's
 * if it's still ahead, else tomorrow night's (while Ramadan lasts). Recomputed
 * on every app start, so the times follow Maghrib as it moves.
 */
export async function ramadanWaterReminders(db: Db, now: Date = new Date()): Promise<WaterReminder[]> {
  const overview = await loadRamadan(db, now);
  if (overview?.status.kind !== 'on' || overview.city === null) return [];
  const settings = await healthSettings.load(db);
  const { night, nightOf } = overview.status;
  const amounts = { targetKcal: null, proteinG: null, waterMl: null };
  const nextFast = fastOn(settings, addDays(nightOf, 1));
  const following = nextFast ? nightPlan(settings, overview.city, addDays(nightOf, 1), nextFast, amounts) : null;
  return REMINDED_WATER_SLOTS.flatMap((kind) => {
    const tonight = night.water.find((w) => w.kind === kind);
    const soon = tonight ? at(nightOf, tonight.atMin) : null;
    if (tonight && soon && soon.instant > now) return [{ kind, date: soon.date, hour: soon.hour, minute: soon.minute, ml: tonight.ml }];
    const later = following?.water.find((w) => w.kind === kind);
    if (!later) return [];
    const next = at(addDays(nightOf, 1), later.atMin);
    return [{ kind, date: next.date, hour: next.hour, minute: next.minute, ml: tonight?.ml ?? null }];
  });
}

/** Nights looked ahead for the next training day. */
const GYM_LOOKAHEAD_DAYS = 7;

/**
 * The next gym reminder: on a training day of fasting, this long after the
 * iftar (tonight's if still ahead). Null when the mode is off or no training
 * day of fasting comes within a week. Recomputed on every app start.
 */
export async function ramadanGymReminder(
  db: Db,
  now: Date = new Date(),
): Promise<{ date: IsoDate; hour: number; minute: number; afterMin: number } | null> {
  const settings = await activeSettings(db);
  const city = settings && cityFor(settings.prayerCity);
  if (!settings || !city) return null;
  const date = todayOf(now);
  for (let i = 0; i < GYM_LOOKAHEAD_DAYS; i++) {
    const day = addDays(date, i);
    if (!fastOn(settings, day) || !(await isTrainingDay(db, settings, day))) continue;
    const time = at(day, prayerTimes(day, placeOn(settings, city, day)).maghribMin + settings.ramadanGymAfterMin);
    if (time.instant > now) return { date: time.date, hour: time.hour, minute: time.minute, afterMin: settings.ramadanGymAfterMin };
  }
  return null;
}
