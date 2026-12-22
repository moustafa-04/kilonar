import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { healthMigrations } from '../../migrations';
import { getActivityDay } from '../../repo/activity-repo';
import { clearManualNutrition, getDayNutrition, saveManualNutrition } from '../../repo/nutrition-repo';
import { healthSettings } from '../../settings';
import { backfillHistory, type HealthDataType, type HealthSource, runHealthSync, syncHealthData, syncRange } from '../sync';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

const ALL: HealthDataType[] = ['nutrition', 'steps', 'sleep', 'heartRate', 'restingHeartRate'];

function fakeSource(overrides: Partial<HealthSource> = {}, granted: HealthDataType[] = ALL): HealthSource {
  return {
    granted: new Set(granted),
    nutritionByDay: async () => [
      { date: '2026-10-22', kcal: 2412.4, proteinG: 151.26, carbsG: 260, fatG: 80.04 },
      { date: '2026-10-23', kcal: 2300, proteinG: 140, carbsG: 250, fatG: 75 },
    ],
    stepsByDay: async () => [{ date: '2026-10-23', value: 8532 }],
    restingHrByDay: async () => [{ date: '2026-10-22', value: 57.26 }],
    sleepSessions: async () => [
      { startTime: at(21, 23, 30), endTime: at(22, 7, 0) },
      { startTime: at(22, 23, 40), endTime: at(23, 7, 5) },
    ],
    heartRateBpms: async () => [...Array.from({ length: 45 }, () => 68), 55, 56, 57, 58, 59],
    ...overrides,
  };
}

describe('Health Connect sync', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  test('writes nutrition per day, rounded, over what was there', async () => {
    await syncHealthData(db, fakeSource(), '2026-10-22', '2026-10-23');

    expect(await getDayNutrition(db, '2026-10-22')).toEqual({
      kcal: 2412,
      proteinG: 151.3,
      carbsG: 260,
      fatG: 80,
      source: 'health_connect',
      complete: true,
    });
    // 10-23 had no calories in the sample; the weight stays untouched.
    expect(await getDayNutrition(db, '2026-10-23')).toMatchObject({ kcal: 2300, source: 'health_connect' });
    const row = await db.first<{ weight_kg: number }>("SELECT weight_kg FROM daily_log WHERE date = '2026-10-23'");
    expect(row?.weight_kg).toBe(75.5);
  });

  test('never overwrites nutrition entered by hand', async () => {
    await saveManualNutrition(db, '2026-10-22', { kcal: 1800, proteinG: 120, carbsG: null, fatG: null });
    await syncHealthData(db, fakeSource(), '2026-10-22', '2026-10-23');

    expect(await getDayNutrition(db, '2026-10-22')).toMatchObject({ kcal: 1800, source: 'manual' });
  });

  test('after "back to Health Connect" the next sync fills the day again', async () => {
    await saveManualNutrition(db, '2026-10-22', { kcal: 1800, proteinG: null, carbsG: null, fatG: null });
    await clearManualNutrition(db, '2026-10-22');
    expect(await getDayNutrition(db, '2026-10-22')).toBeNull();

    await syncHealthData(db, fakeSource(), '2026-10-22', '2026-10-23');
    expect(await getDayNutrition(db, '2026-10-22')).toMatchObject({ kcal: 2412, source: 'health_connect' });
  });

  test('a day Health Connect has no data for keeps its calories', async () => {
    await syncHealthData(db, fakeSource(), '2026-10-20', '2026-10-23');
    expect(await getDayNutrition(db, '2026-10-20')).toMatchObject({ kcal: 2350, source: null });
  });

  test('activity: steps, sleep by wake-up day, resting HR from records or from sleep samples', async () => {
    await syncHealthData(db, fakeSource(), '2026-10-22', '2026-10-23');

    expect(await getActivityDay(db, '2026-10-22')).toEqual({
      date: '2026-10-22',
      steps: null,
      sleepMin: 450,
      sleepStart: at(21, 23, 30),
      sleepEnd: at(22, 7, 0),
      restingHr: 57.3,
    });
    // No RestingHeartRate record on 10-23: estimated from the night's heart-rate samples.
    expect(await getActivityDay(db, '2026-10-23')).toMatchObject({ steps: 8532, sleepMin: 445, restingHr: 57 });
  });

  test('a later sync without some fields keeps what was already there', async () => {
    await syncHealthData(db, fakeSource(), '2026-10-22', '2026-10-23');
    await syncHealthData(
      db,
      fakeSource({ stepsByDay: async () => [{ date: '2026-10-23', value: 9100 }], sleepSessions: async () => [] }),
      '2026-10-23',
      '2026-10-23',
    );

    expect(await getActivityDay(db, '2026-10-23')).toMatchObject({ steps: 9100, sleepMin: 445, restingHr: 57 });
  });

  test('only reads the types the user allowed', async () => {
    const forbidden = async () => {
      throw new Error('not allowed');
    };
    const source = fakeSource(
      { stepsByDay: forbidden, sleepSessions: forbidden, heartRateBpms: forbidden, restingHrByDay: forbidden },
      ['nutrition'],
    );

    const result = await syncHealthData(db, source, '2026-10-22', '2026-10-23');
    expect(result).toEqual({ from: '2026-10-22', to: '2026-10-23', nutritionDays: 2, activityDays: 0 });
  });

  test('runHealthSync records the last sync, or the error', async () => {
    const now = new Date('2026-10-24T09:00:00Z');
    await runHealthSync(db, fakeSource(), '2026-10-24', now);
    expect(await healthSettings.load(db)).toMatchObject({ hcLastSyncAt: now.toISOString(), hcLastError: null });

    const failing = fakeSource({
      nutritionByDay: async () => {
        throw new Error('Health Connect is busy');
      },
    });
    await expect(runHealthSync(db, failing, '2026-10-24')).rejects.toThrow('busy');
    expect(await healthSettings.load(db)).toMatchObject({
      hcLastSyncAt: now.toISOString(),
      hcLastError: 'Health Connect is busy',
    });
  });

  test('syncRange: 60 days the first time, then from 3 days before the last sync', () => {
    expect(syncRange(null, '2026-10-24')).toEqual({ from: '2026-08-26', to: '2026-10-24' });
    expect(syncRange(new Date(2026, 9, 20, 12).toISOString(), '2026-10-24')).toEqual({
      from: '2026-10-17',
      to: '2026-10-24',
    });
    expect(syncRange(new Date(2026, 0, 1, 12).toISOString(), '2026-10-24').from).toBe('2026-08-26');
  });

  describe('one-time history import', () => {
    const date = '2026-10-25';
    /** Steps for every day it's asked about; counts the requested ranges. */
    function historySource(fail = false) {
      const ranges: [string, string][] = [];
      const source = fakeSource({
        nutritionByDay: async () => [],
        sleepSessions: async () => [],
        restingHrByDay: async () => [],
        heartRateBpms: jest.fn(async () => []),
        stepsByDay: async (from, to) => {
          ranges.push([from, to]);
          if (fail) throw new Error('older than 30 days needs READ_HEALTH_DATA_HISTORY');
          return [{ date: from, value: 7000 }];
        },
      });
      return { source, ranges };
    }

    test('reads two years before the 60-day window in 30-day steps, newest first, once', async () => {
      const { source, ranges } = historySource();
      const days = await backfillHistory(db, source, date);
      expect(ranges[0]).toEqual(['2026-07-28', '2026-08-26']);
      expect(ranges.at(-1)?.[0]).toBe('2024-10-26');
      expect(days).toBe(ranges.length);
      expect(source.heartRateBpms).not.toHaveBeenCalled();
      expect((await getActivityDay(db, '2026-07-28'))?.steps).toBe(7000);

      expect(await backfillHistory(db, source, '2026-10-26')).toBeNull();
    });

    test('without the permission: keeps nothing, tries again a week later', async () => {
      const { source } = historySource(true);
      expect(await backfillHistory(db, source, date, new Date('2026-10-25T08:00:00Z'))).toBe(0);
      expect((await healthSettings.load(db)).hcHistoryImportedAt).toBeNull();
      expect(await backfillHistory(db, source, '2026-10-28')).toBeNull();
      expect(await backfillHistory(db, historySource().source, '2026-11-01')).toBeGreaterThan(0);
      expect((await healthSettings.load(db)).hcHistoryImportedAt).not.toBeNull();
    });
  });
});
