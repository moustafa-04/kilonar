import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { healthMigrations } from '../migrations';
import { loadRecovery } from '../recovery-overview';

const DATE = '2026-11-22';

describe('the recovery card with the sentinel', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  });
  afterEach(() => db.close());

  const night = (date: string, restingHr: number, sleepMin: number) =>
    db.run("INSERT INTO activity_day (date, sleep_min, resting_hr, synced_at) VALUES (?, ?, ?, 'x')", [date, sleepMin, restingHr]);

  test('two days 5 bpm above the 14 before: alarm, from what Mi Fitness sent', async () => {
    for (let i = 20; i >= 2; i--) await night(addDays(DATE, -i), 54, 450);
    await night(addDays(DATE, -1), 59, 440);
    await night(DATE, 60, 430);
    const o = await loadRecovery(db, DATE);
    expect(o.sentinel).toMatchObject({ ok: true, level: 'alarm', cause: 'rhr', today: { restingHr: 60, rhrDelta: 6 } });
  });

  test('a week of data: how many more days it needs', async () => {
    for (let i = 7; i >= 1; i--) await night(addDays(DATE, -i), 54, 450);
    expect((await loadRecovery(db, DATE)).sentinel).toEqual({ ok: false, needDays: 7 });
  });
});
