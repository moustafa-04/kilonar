import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { loadDailyTarget } from '../daily-target-overview';
import { loadFluctuation } from '../fluctuation-overview';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';

const SATURDAY = '2026-11-07'; // The default week starts on Saturday.

describe('the food tab', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  });
  afterEach(() => db.close());

  const log = (date: string, kcal: number | null, proteinG: number | null, sodiumMg: number | null) =>
    db.run(
      `INSERT INTO daily_log (date, kcal, protein_g, sodium_mg, updated_at) VALUES (?, ?, ?, ?, 'x')
       ON CONFLICT(date) DO UPDATE SET kcal = excluded.kcal, protein_g = excluded.protein_g, sodium_mg = excluded.sodium_mg`,
      [date, kcal, proteinG, sodiumMg],
    );

  test('before the first check-in there is no number to give', async () => {
    expect((await loadDailyTarget(db, SATURDAY)).balance).toBeNull();
  });

  test("today's number, what's eaten, protein left and today's sodium", async () => {
    await db.run('INSERT INTO weekly_checkins (week_start, kcal_target, created_at) VALUES (?, ?, ?)', [SATURDAY, 2900, 'x']);
    await saveWeight(db, SATURDAY, 76);
    for (let i = 1; i <= 14; i++) await log(addDays(SATURDAY, -i), 2900, 150, 3000);
    await log(SATURDAY, 3300, 150, 3000);
    await log(addDays(SATURDAY, 1), 3300, 150, 3000);
    await log(addDays(SATURDAY, 2), 1200, 60, 5600);

    const o = await loadDailyTarget(db, addDays(SATURDAY, 2));
    expect(o.balance).toMatchObject({ targetKcal: 2740, shiftKcal: -160, daysLeft: 5 });
    expect(o.eatenKcal).toBe(1200);
    expect(o.proteinG).toBe(60);
    expect(o.proteinMinG).toBeCloseTo(1.6 * 76);
    expect(o.sodium).toMatchObject({ mg: 5600, usualMg: 3000, high: true });
    expect(o.sodium?.waterKg).toBeCloseTo(0.81, 1);
  });

  describe('why the weight went up', () => {
    /** Three weeks of steady weights and 3 g of sodium a day, then `sodium` the day before a `rise`. */
    async function history(rise: number, sodium: number) {
      const today = addDays(SATURDAY, 21);
      for (let i = 0; i <= 21; i++) {
        const date = addDays(SATURDAY, i);
        await saveWeight(db, date, 75 + i * 0.02 + (i % 2 ? 0.05 : -0.05) + (i === 21 ? rise : 0));
        await log(date, 2900, 150, i === 20 ? sodium : 3000);
      }
      return today;
    }

    test('a rise too small to be an episode is still explained by a salty day before it', async () => {
      const today = await history(0.5, 6000);
      const o = await loadFluctuation(db, today);
      expect(o.episode).toBeNull();
      expect(o.sodiumRise).toMatchObject({ date: addDays(today, -1), mg: 6000, usualMg: 3000 });
      expect(o.sodiumRise?.riseKg).toBeCloseTo(0.5, 0);
      expect(o.sodiumRise?.waterKg).toBeCloseTo(0.93, 1);
    });

    test('the same rise after an ordinary day: nothing to say about sodium', async () => {
      const today = await history(0.5, 3100);
      expect((await loadFluctuation(db, today)).sodiumRise).toBeNull();
    });

    test('a salty day with no rise the next morning: nothing to explain', async () => {
      const today = await history(0, 6000);
      expect((await loadFluctuation(db, today)).sodiumRise).toBeNull();
    });
  });
});
