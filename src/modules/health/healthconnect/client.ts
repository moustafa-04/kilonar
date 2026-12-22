import { Linking } from 'react-native';
import {
  aggregateGroupByPeriod,
  type AggregateResultRecordType,
  type AggregationGroupResult,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  type RecordResult,
  type RecordType,
  requestPermission,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';

import { addDays, type IsoDate, startOfDayInstant } from '@/core/dates';

import type { RawNutritionRecord } from '../logic/nutrition-records';

import type { HealthDataType, HealthSource } from './sync';

/** The only file that talks to the native Health Connect module. */

/** `unsupported`: an Android before 9, where it can't be installed. `not_installed` can also be one too old to use; Android doesn't tell them apart. */
export type HealthConnectAvailability = 'available' | 'not_installed' | 'unsupported';

const RECORD_TYPES = {
  nutrition: 'Nutrition',
  steps: 'Steps',
  sleep: 'SleepSession',
  heartRate: 'HeartRate',
  restingHeartRate: 'RestingHeartRate',
} as const satisfies Record<HealthDataType, RecordType>;

export const HEALTH_DATA_TYPES = Object.keys(RECORD_TYPES) as HealthDataType[];

const PLAY_STORE_URL = 'market://details?id=com.google.android.apps.healthdata';

export async function getAvailability(): Promise<HealthConnectAvailability> {
  const status = await getSdkStatus();
  if (status === SdkAvailabilityStatus.SDK_AVAILABLE) return 'available';
  return status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ? 'not_installed' : 'unsupported';
}

let initializing: Promise<boolean> | null = null;

async function ensureInitialized(): Promise<void> {
  initializing ??= initialize();
  if (!(await initializing)) {
    initializing = null;
    throw new Error('Health Connect could not be initialized');
  }
}

function toDataTypes(permissions: readonly { accessType: string; recordType: string }[]): Set<HealthDataType> {
  const granted = new Set<HealthDataType>();
  for (const type of HEALTH_DATA_TYPES) {
    if (permissions.some((p) => p.accessType === 'read' && p.recordType === RECORD_TYPES[type])) granted.add(type);
  }
  return granted;
}

export async function getGrantedTypes(): Promise<Set<HealthDataType>> {
  await ensureInitialized();
  return toDataTypes(await getGrantedPermissions());
}

/** Shows Health Connect's permission screen for every type we read, plus access to older history. */
export async function requestReadAccess(): Promise<Set<HealthDataType>> {
  await ensureInitialized();
  const granted = await requestPermission([
    ...HEALTH_DATA_TYPES.map((type) => ({ accessType: 'read' as const, recordType: RECORD_TYPES[type] })),
    { accessType: 'read', recordType: 'ReadHealthDataHistory' },
  ]);
  return toDataTypes(granted);
}

export function openSettings(): void {
  openHealthConnectSettings();
}

export function openPlayStore(): Promise<void> {
  return Linking.openURL(PLAY_STORE_URL);
}

/** Daily buckets in local time; Health Connect removes duplicates between apps. */
async function byDay<T extends AggregateResultRecordType>(
  recordType: T,
  from: IsoDate,
  to: IsoDate,
): Promise<AggregationGroupResult<T>[]> {
  const buckets = await aggregateGroupByPeriod({
    recordType,
    timeRangeFilter: { operator: 'between', startTime: startOfDayInstant(from), endTime: startOfDayInstant(addDays(to, 1)) },
    timeRangeSlicer: { period: 'DAYS', length: 1 },
  });
  // Empty days come back as zeros; a day with no data source has no data.
  return buckets.filter((b) => b.result.dataOrigins.length > 0);
}

/** Bucket start times are local date-times like "2026-10-03T00:00". */
const bucketDate = (startTime: string): IsoDate => startTime.slice(0, 10);

async function readAll<T extends RecordType>(recordType: T, startTime: string, endTime: string): Promise<RecordResult<T>[]> {
  const records: RecordResult<T>[] = [];
  let pageToken: string | undefined;
  do {
    const page = await readRecords(recordType, {
      timeRangeFilter: { operator: 'between', startTime, endTime },
      pageToken,
    });
    records.push(...page.records);
    pageToken = page.pageToken || undefined;
  } while (pageToken);
  return records;
}

/** The food app's nutrition records, one by one, as written: to see what it shares. Nothing is stored. */
export async function readNutritionRecords(from: IsoDate, to: IsoDate): Promise<RawNutritionRecord[]> {
  await ensureInitialized();
  const records = await readAll('Nutrition', startOfDayInstant(from), startOfDayInstant(addDays(to, 1)));
  return records.map((r) => {
    const amounts: Record<string, number> = {};
    for (const [key, value] of Object.entries(r)) {
      if (!value || typeof value !== 'object') continue;
      const amount = 'inKilocalories' in value ? value.inKilocalories : 'inGrams' in value ? value.inGrams : null;
      if (typeof amount === 'number' && amount >= 0) amounts[key] = amount;
    }
    return {
      startTime: r.startTime,
      name: r.name?.trim() || null,
      mealType: r.mealType,
      origin: r.metadata?.dataOrigin ?? null,
      amounts,
    };
  });
}

export async function createHealthConnectSource(): Promise<HealthSource> {
  const granted = await getGrantedTypes();

  return {
    granted,

    foodRecords: readNutritionRecords,

    async nutritionByDay(from, to) {
      return (await byDay('Nutrition', from, to)).map((b) => ({
        date: bucketDate(b.startTime),
        kcal: b.result.ENERGY_TOTAL?.inKilocalories ?? 0,
        proteinG: b.result.PROTEIN_TOTAL?.inGrams ?? 0,
        carbsG: b.result.TOTAL_CARBOHYDRATE_TOTAL?.inGrams ?? 0,
        fatG: b.result.TOTAL_FAT_TOTAL?.inGrams ?? 0,
        // An app that doesn't share sodium comes back as 0: unknown, not none.
        sodiumMg: b.result.SODIUM_TOTAL?.inMilligrams || null,
      }));
    },

    async stepsByDay(from, to) {
      return (await byDay('Steps', from, to)).map((b) => ({ date: bucketDate(b.startTime), value: b.result.COUNT_TOTAL }));
    },

    async restingHrByDay(from, to) {
      return (await byDay('RestingHeartRate', from, to))
        .filter((b) => b.result.BPM_AVG > 0)
        .map((b) => ({ date: bucketDate(b.startTime), value: b.result.BPM_AVG }));
    },

    async sleepSessions(from, to) {
      const sessions = await readAll('SleepSession', startOfDayInstant(from), startOfDayInstant(addDays(to, 1)));
      return sessions.map((s) => ({ startTime: s.startTime, endTime: s.endTime, stages: s.stages }));
    },

    async heartRateBpms(startTime, endTime) {
      const records = await readAll('HeartRate', startTime, endTime);
      const start = Date.parse(startTime);
      const end = Date.parse(endTime);
      return records.flatMap((r) =>
        r.samples
          .filter((s) => {
            const time = Date.parse(s.time);
            return time >= start && time <= end;
          })
          .map((s) => s.beatsPerMinute),
      );
    },
  };
}
