import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { PlannedWorkout } from '@/core/modules/types';
import { setFeature } from '@/core/settings/core-settings';
import { createTestDb } from '@/test-utils/node-db';

import { loadHydration } from '../hydration-overview';
import { healthMigrations } from '../migrations';
import { insertCreatineTrial } from '../repo/creatine-repo';
import { saveWeight } from '../repo/daily-log-repo';
import { healthSettings } from '../settings';

const DATE = '2026-11-23';
const plan = (over: Partial<PlannedWorkout> = {}): PlannedWorkout => ({
  trainingDay: true,
  focus: 'push',
  title: 'الاثنين',
  startMin: 1130,
  minutes: 72,
  done: false,
  ...over,
});

describe("the day's water", () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await saveWeight(db, DATE, 76);
    setActiveModules([{ id: 'gym', title: 'gym', migrations: [], plannedWorkout: async () => plan() }]);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test("a training day by the schedule: the usual session's length, marked until imported", async () => {
    await db.run("INSERT INTO activity_day (date, steps, synced_at) VALUES (?, 11000, 'x')", [DATE]);
    const o = await loadHydration(db, DATE);
    expect(o).toMatchObject({ workoutMin: 72, steps: 11000, creatine: null });
    expect(o?.hydration).toMatchObject({ baseMl: 2660, stepsMl: 360, workoutMl: 600, creatineMl: 0, workoutEstimated: true });
  });

  test('a rest day picked on the pre-gym card: no training water', async () => {
    await healthSettings.save(db, 'preGymChoice', { date: DATE, focus: 'rest' });
    expect((await loadHydration(db, DATE))?.workoutMin).toBeNull();
  });

  test('the gym turned off: no training water, whatever its old schedule says', async () => {
    expect(await loadHydration(db, DATE)).toMatchObject({ gym: true, workoutMin: 72 });
    await setFeature(db, 'gym', false);
    expect(await loadHydration(db, DATE)).toMatchObject({ gym: false, workoutMin: null, hydration: { workoutMl: 0 } });
  });

  test("today's workout imported: its own length, not an estimate", async () => {
    setActiveModules([{ id: 'gym', title: 'gym', migrations: [], plannedWorkout: async () => plan({ minutes: 95, done: true }) }]);
    expect((await loadHydration(db, DATE))?.hydration).toMatchObject({ workoutMl: expect.closeTo(791.7, 1), workoutEstimated: false });
  });

  test('creatine follows a running trial, until switched by hand', async () => {
    await setFeature(db, 'creatine', true);
    expect(await loadHydration(db, DATE)).toMatchObject({ creatine: false, creatineAuto: true });
    await insertCreatineTrial(db, { startDate: '2026-11-10', baselineTdee: null, baselineSource: null });
    expect(await loadHydration(db, DATE)).toMatchObject({ creatine: true, creatineAuto: true, hydration: { creatineMl: 600 } });
    await healthSettings.save(db, 'creatineWater', false);
    expect(await loadHydration(db, DATE)).toMatchObject({ creatine: false, creatineAuto: false });

    // The feature turned off: its water goes with it, whatever was set.
    await healthSettings.save(db, 'creatineWater', true);
    await setFeature(db, 'creatine', false);
    expect(await loadHydration(db, DATE)).toMatchObject({ creatine: null, hydration: { creatineMl: 0 } });
  });

  test('no weight yet: nothing to build on', async () => {
    expect(await loadHydration(db, '2026-11-01')).toBeNull();
  });
});
