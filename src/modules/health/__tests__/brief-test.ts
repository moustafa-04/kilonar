import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import { setFeature } from '@/core/settings/core-settings';
import { createTestDb } from '@/test-utils/node-db';

import { healthBrief } from '../brief';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';

const DATE = '2026-11-23';

describe("health's lines in the morning brief", () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await saveWeight(db, DATE, 76);
    await db.run("INSERT INTO weekly_checkins (week_start, created_at, kcal_target) VALUES ('2026-11-21', 'x', 2700)");
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test("a calm day: the day's number first, then the water", async () => {
    await saveManualNutrition(db, DATE, { kcal: 1200, proteinG: 80, carbsG: 150, fatG: 40 });
    const items = await healthBrief.load(db, DATE);
    expect(items.map((i) => i.id)).toEqual(['health.target', 'health.water']);
    expect(items[0]?.text).toContain('باقي');
  });

  test('a resting HR 5+ above normal two days running is the most pressing line after the number', async () => {
    for (let i = 20; i >= 2; i--) {
      await db.run("INSERT INTO activity_day (date, resting_hr, sleep_min, synced_at) VALUES (?, 54, 450, 'x')", [addDays(DATE, -i)]);
    }
    await db.run("INSERT INTO activity_day (date, resting_hr, sleep_min, synced_at) VALUES (?, 60, 440, 'x')", [addDays(DATE, -1)]);
    await db.run("INSERT INTO activity_day (date, resting_hr, sleep_min, synced_at) VALUES (?, 61, 430, 'x')", [DATE]);
    const sentinel = (await healthBrief.load(db, DATE)).find((i) => i.id === 'health.sentinel');
    expect(sentinel).toMatchObject({ priority: 95, tone: 'danger', section: 'body.recovery' });
    expect(sentinel?.text).toContain('خفّف أوزان اليوم');

    // Without the gym there are no weights to take off.
    await setFeature(db, 'gym', false);
    const everyday = (await healthBrief.load(db, DATE)).find((i) => i.id === 'health.sentinel');
    expect(everyday).toMatchObject({ priority: 95, tone: 'danger' });
    expect(everyday?.text).toContain('خفّف جهدك اليوم');
  });
});
