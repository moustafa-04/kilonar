import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { loadFuelCheck } from '../fuel-check';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';

const FROM = '2026-11-08';
const TO = '2026-11-14';

describe('how fed and recovered a stretch was', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await saveWeight(db, '2026-11-01', 76);
    await db.run("INSERT INTO weekly_checkins (week_start, created_at, kcal_target) VALUES ('2026-11-07', 'x', 2700)");
    for (let i = 22; i >= 0; i--) {
      await db.run("INSERT INTO activity_day (date, resting_hr, sleep_min, synced_at) VALUES (?, 54, 450, 'x')", [addDays(TO, -i)]);
    }
  });
  afterEach(() => db.close());

  test('calories against the week target, protein per kg, the sentinel, and the days meeting all three', async () => {
    for (let d = FROM; d <= TO; d = addDays(d, 1)) {
      await saveManualNutrition(db, d, { kcal: d < '2026-11-11' ? 2700 : 2160, proteinG: 150, carbsG: null, fatG: null });
    }
    const c = await loadFuelCheck(db, FROM, TO);
    expect(c).toMatchObject({ days: 7, loggedDays: 7, strainedDays: 0, judgedDays: 7 });
    expect(c?.kcalRatio).toBeCloseTo((3 * 1 + 4 * 0.8) / 7);
    expect(c?.proteinGPerKg).toBeCloseTo(150 / 76);
    expect(c?.compliance).toBeCloseTo(3 / 7);
  });

  test('nothing eaten logged and no resting HR: nothing to say', async () => {
    await db.run('DELETE FROM activity_day');
    expect(await loadFuelCheck(db, FROM, TO)).toBeNull();
  });
});
