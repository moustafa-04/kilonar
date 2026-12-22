import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { loadHonesty } from '../honesty-overview';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';

const DATE = '2026-11-23';

describe('is the app honest?', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  test('three weeks into the bulk: nothing the scale can judge yet, said plainly', async () => {
    const o = await loadHonesty(db, '2026-10-24');
    expect(o).toMatchObject({ weeks: [], errorKcal: null, accuracy: null, pace: null, factor: null });
  });

  test('a program that began midweek leaves that week out too', async () => {
    // The check-in week of 3 October; the program began on its fourth day.
    for (let d = '2026-10-24'; d <= '2026-11-01'; d = addDays(d, 1)) await saveWeight(db, d, 75.5);
    await db.run("UPDATE programs SET start_date = '2026-10-06' WHERE end_date IS NULL");
    await db.run("INSERT INTO weekly_checkins (week_start, created_at, tdee, kcal_target) VALUES ('2026-10-03', 'x', 2450, 2700)");
    expect((await loadHonesty(db, '2026-11-01')).weeks).toEqual([]);
  });

  test('weeks of food and weigh-ins after the transition: each check-in week against the scale', async () => {
    // Gaining ~0.25 kg a week on 2,700 kcal from the sample's last weigh-in.
    for (let i = 1, d = '2026-10-24'; d <= DATE; i++, d = addDays(d, 1)) {
      await saveWeight(db, d, 75.5 + i * 0.036);
      await saveManualNutrition(db, d, { kcal: 2700, proteinG: 150, carbsG: null, fatG: null });
    }
    for (const weekStart of ['2026-10-17', '2026-10-24', '2026-10-31', '2026-11-07']) {
      await db.run("INSERT INTO weekly_checkins (week_start, created_at, tdee, kcal_target) VALUES (?, 'x', 2450, 2700)", [weekStart]);
    }
    const o = await loadHonesty(db, DATE);
    expect(o.weeks.map((w) => w.weekStart)).toEqual(['2026-10-17', '2026-10-24', '2026-10-31', '2026-11-07']);
    // The two weeks fully on 2,700 kcal: predicted and actual both a gain.
    expect(o.weeks.slice(-2).every((w) => w.predictedKg > 0 && w.actualKg > 0)).toBe(true);
    expect(o.accuracy).not.toBeNull();
    expect(o.pace).not.toBeNull();
  });
});
