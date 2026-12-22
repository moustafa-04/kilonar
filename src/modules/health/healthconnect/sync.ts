import { addDays, type IsoDate, toIsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';
import { loadWorkoutWindows } from '@/core/modules/active-modules';

import {
  type DayNutrition,
  type DayValue,
  restingHrFromSamples,
  type SleepNight,
  type SleepSessionData,
  sleepByWakeDay,
} from '../logic/daily-health';
import type { RawNutritionRecord } from '../logic/nutrition-records';
import { replaceFoodEntries } from '../repo/food-entries-repo';
import { healthSettings } from '../settings';
import { ACTIVITY_DAY, DAILY_LOG, FOOD_ENTRIES, WORKOUT_HR } from '../tables';

export type HealthDataType = 'nutrition' | 'steps' | 'sleep' | 'heartRate' | 'restingHeartRate';

/**
 * Where health data comes from. On the phone this is Health Connect
 * (client.ts); tests pass a fake. Days are local calendar days.
 */
export interface HealthSource {
  /** The data types the user allowed us to read. */
  granted: ReadonlySet<HealthDataType>;
  nutritionByDay(from: IsoDate, to: IsoDate): Promise<DayNutrition[]>;
  /** Each food, one by one, for the clean-eating score; optional, so a source without it still syncs. */
  foodRecords?(from: IsoDate, to: IsoDate): Promise<RawNutritionRecord[]>;
  stepsByDay(from: IsoDate, to: IsoDate): Promise<DayValue[]>;
  restingHrByDay(from: IsoDate, to: IsoDate): Promise<DayValue[]>;
  sleepSessions(from: IsoDate, to: IsoDate): Promise<SleepSessionData[]>;
  heartRateBpms(startTime: string, endTime: string): Promise<number[]>;
}

export interface SyncResult {
  from: IsoDate;
  to: IsoDate;
  nutritionDays: number;
  activityDays: number;
}

/** First sync looks back this far; later syncs re-read a few days, since apps often sync late. */
const FIRST_SYNC_DAYS = 60;
const RESYNC_OVERLAP_DAYS = 3;

export function syncRange(lastSyncAt: string | null, date: IsoDate): { from: IsoDate; to: IsoDate } {
  const earliest = addDays(date, -(FIRST_SYNC_DAYS - 1));
  if (!lastSyncAt) return { from: earliest, to: date };
  const from = addDays(toIsoDate(new Date(lastSyncAt)), -RESYNC_OVERLAP_DAYS);
  return { from: from < earliest ? earliest : from, to: date };
}

/**
 * Copies Health Connect data for [from, to] into the database.
 * Nutrition you entered by hand (nutrition_source = 'manual') is never
 * overwritten, and a day Health Connect has no data for is left as it is.
 */
export async function syncHealthData(
  db: Db,
  source: HealthSource,
  from: IsoDate,
  to: IsoDate,
  now: Date = new Date(),
  /** Estimate a missing resting HR from each night's heart-rate samples (one read per night: skipped for history). */
  { heartRateFallback = true }: { heartRateFallback?: boolean } = {},
): Promise<SyncResult> {
  const { granted } = source;
  const nutrition = granted.has('nutrition') ? await source.nutritionByDay(from, to) : [];
  const foods = granted.has('nutrition') && source.foodRecords ? await source.foodRecords(from, to) : null;
  const steps = granted.has('steps') ? await source.stepsByDay(from, to) : [];
  const resting = granted.has('restingHeartRate') ? await source.restingHrByDay(from, to) : [];
  // Start a day early so the first morning's night is complete.
  const nights = granted.has('sleep')
    ? sleepByWakeDay(await source.sleepSessions(addDays(from, -1), to)).filter((n) => n.date >= from && n.date <= to)
    : [];

  const restingByDate = new Map(resting.map((r) => [r.date, r.value]));
  if (granted.has('heartRate') && heartRateFallback) {
    for (const night of nights) {
      if (restingByDate.has(night.date)) continue;
      const bpm = restingHrFromSamples(await source.heartRateBpms(night.start, night.end));
      if (bpm !== null) restingByDate.set(night.date, bpm);
    }
  }

  const activity = new Map<IsoDate, { steps: number | null; sleep: SleepNight | null; restingHr: number | null }>();
  const day = (date: IsoDate) => {
    const entry = activity.get(date) ?? { steps: null, sleep: null, restingHr: null };
    activity.set(date, entry);
    return entry;
  };
  for (const s of steps) day(s.date).steps = Math.round(s.value);
  for (const n of nights) day(n.date).sleep = n;
  for (const [date, bpm] of restingByDate) day(date).restingHr = Math.round(bpm * 10) / 10;

  const stamp = now.toISOString();
  await db.transaction(async (tx) => {
    for (const n of nutrition) {
      await tx.run(
        `INSERT INTO ${DAILY_LOG} (date, kcal, protein_g, carbs_g, fat_g, sodium_mg, nutrition_source, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'health_connect', ?)
         ON CONFLICT(date) DO UPDATE SET
           kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
           fat_g = excluded.fat_g, sodium_mg = excluded.sodium_mg,
           nutrition_source = excluded.nutrition_source, updated_at = excluded.updated_at
         WHERE ${DAILY_LOG}.nutrition_source IS NOT 'manual'`,
        [n.date, Math.round(n.kcal), round1(n.proteinG), round1(n.carbsG), round1(n.fatG), n.sodiumMg == null ? null : Math.round(n.sodiumMg), stamp],
      );
    }
    if (foods) await replaceFoodEntries(tx, from, to, foods, stamp);
    for (const [date, a] of activity) {
      await tx.run(
        `INSERT INTO ${ACTIVITY_DAY} (date, steps, sleep_min, sleep_start, sleep_end, resting_hr, synced_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(date) DO UPDATE SET
           steps = COALESCE(excluded.steps, ${ACTIVITY_DAY}.steps),
           sleep_min = COALESCE(excluded.sleep_min, ${ACTIVITY_DAY}.sleep_min),
           sleep_start = COALESCE(excluded.sleep_start, ${ACTIVITY_DAY}.sleep_start),
           sleep_end = COALESCE(excluded.sleep_end, ${ACTIVITY_DAY}.sleep_end),
           resting_hr = COALESCE(excluded.resting_hr, ${ACTIVITY_DAY}.resting_hr),
           synced_at = excluded.synced_at`,
        [date, a.steps, a.sleep?.minutes ?? null, a.sleep?.start ?? null, a.sleep?.end ?? null, a.restingHr, stamp],
      );
    }
  });

  notifyTablesChanged(DAILY_LOG, ACTIVITY_DAY, FOOD_ENTRIES);
  return { from, to, nutritionDays: nutrition.length, activityDays: activity.size };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Workouts can be imported days later, so look this far back for workouts without heart rate. */
const WORKOUT_HR_LOOKBACK_DAYS = 60;
/** The watch may sync late: retry workouts with no samples for this many days. */
const WORKOUT_HR_RETRY_DAYS = 3;

/**
 * Stores the average heart rate during every finished workout (from any
 * module that provides workout windows) that doesn't have one yet.
 * Returns how many workouts were measured.
 */
export async function syncWorkoutHeartRate(
  db: Db,
  source: HealthSource,
  date: IsoDate,
  now: Date = new Date(),
): Promise<number> {
  if (!source.granted.has('heartRate')) return 0;
  const windows = await loadWorkoutWindows(db, addDays(date, -(WORKOUT_HR_LOOKBACK_DAYS - 1)), date);
  const known = new Map(
    (await db.all<{ start: string; samples: number }>(`SELECT start, samples FROM ${WORKOUT_HR}`)).map((r) => [
      r.start,
      r.samples,
    ]),
  );
  const retryFrom = addDays(date, -WORKOUT_HR_RETRY_DAYS);

  let measured = 0;
  for (const w of windows) {
    if (Date.parse(w.end) > now.getTime()) continue;
    const samples = known.get(w.start);
    if (samples !== undefined && (samples > 0 || w.date < retryFrom)) continue;
    const bpms = (await source.heartRateBpms(w.start, w.end)).filter((b) => b >= 30 && b <= 220);
    const avg = bpms.length > 0 ? bpms.reduce((sum, b) => sum + b, 0) / bpms.length : null;
    await db.run(
      `INSERT INTO ${WORKOUT_HR} (start, end, date, avg_hr, samples, synced_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(start) DO UPDATE SET end = excluded.end, date = excluded.date, avg_hr = excluded.avg_hr,
         samples = excluded.samples, synced_at = excluded.synced_at`,
      [w.start, w.end, w.date, avg === null ? null : round1(avg), bpms.length, now.toISOString()],
    );
    if (bpms.length > 0) measured++;
  }
  if (measured > 0) notifyTablesChanged(WORKOUT_HR);
  return measured;
}

/** Syncs from the last sync (or the last 60 days) through `date`, recording success or the error. */
export async function runHealthSync(db: Db, source: HealthSource, date: IsoDate, now: Date = new Date()): Promise<SyncResult> {
  const settings = await healthSettings.load(db);
  const { from, to } = syncRange(settings.hcLastSyncAt, date);
  try {
    const result = await syncHealthData(db, source, from, to, now);
    await syncWorkoutHeartRate(db, source, date, now);
    await healthSettings.save(db, 'hcLastSyncAt', now.toISOString());
    await healthSettings.save(db, 'hcLastError', null);
    return result;
  } catch (error) {
    await healthSettings.save(db, 'hcLastError', error instanceof Error ? error.message : String(error));
    throw error;
  }
}

/** How far back the one-time history import reads, and in what steps. */
const HISTORY_DAYS = 730;
const HISTORY_CHUNK_DAYS = 30;
/** Without the history permission older reads fail or come back empty: try again at most weekly. */
const HISTORY_RETRY_DAYS = 7;

/**
 * Once: imports up to two years of older Health Connect data (before the
 * regular 60-day window), newest first in 30-day steps, so the pattern
 * detector has more to learn from. It needs READ_HEALTH_DATA_HISTORY, which
 * Health Connect doesn't report back as granted, so this simply tries:
 * data → done; an error or nothing → try again in a week.
 * Returns the number of days imported, or null when it didn't run.
 */
export async function backfillHistory(db: Db, source: HealthSource, date: IsoDate, now: Date = new Date()): Promise<number | null> {
  if (source.granted.size === 0) return null;
  const settings = await healthSettings.load(db);
  if (settings.hcHistoryImportedAt) return null;
  if (settings.hcHistoryTriedAt && addDays(toIsoDate(new Date(settings.hcHistoryTriedAt)), HISTORY_RETRY_DAYS) > date) return null;

  const oldest = addDays(date, -(HISTORY_DAYS - 1));
  let to = addDays(date, -FIRST_SYNC_DAYS);
  let days = 0;
  try {
    while (to >= oldest) {
      const chunkFrom = addDays(to, -(HISTORY_CHUNK_DAYS - 1));
      const from = chunkFrom < oldest ? oldest : chunkFrom;
      const result = await syncHealthData(db, source, from, to, now, { heartRateFallback: false });
      days += result.activityDays + result.nutritionDays;
      to = addDays(from, -1);
    }
  } catch (error) {
    // Most likely no history permission; keep what came in and try again later.
    console.warn('Health Connect history import stopped', error);
  }
  await healthSettings.save(db, days > 0 ? 'hcHistoryImportedAt' : 'hcHistoryTriedAt', now.toISOString());
  return days;
}
