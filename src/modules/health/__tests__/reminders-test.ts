import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { healthMigrations } from '../migrations';
import { healthReminders } from '../reminders';

describe('health reminders', () => {
  test('weigh-in daily, check-in weekly, measurement on the next due day', async () => {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);

    const reminders = await healthReminders(db, '2026-10-24');
    expect(reminders.map((r) => [r.id, r.schedule])).toEqual([
      ['health.weighIn', { kind: 'daily' }],
      ['health.checkIn', { kind: 'weekly' }],
      // Last measurement 2026-10-17 + 14 days.
      ['health.measure', { kind: 'once', date: '2026-10-31' }],
    ]);

    // Overdue (or never measured): today.
    expect((await healthReminders(db, '2026-11-05'))[2]?.schedule).toEqual({ kind: 'once', date: '2026-11-05' });
    db.close();
  });

  test('bedtime: half an hour before the usual bedtime, once there is one', async () => {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    const date = '2026-10-24';
    expect((await healthReminders(db, date)).some((r) => r.id === 'health.bedtime')).toBe(false);

    for (let i = 0; i < 7; i++) {
      const day = addDays(date, -i);
      const [y, m, d] = addDays(day, -1).split('-').map(Number);
      const start = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, 23, 40).toISOString();
      await db.run('INSERT INTO activity_day (date, sleep_min, sleep_start, sleep_end, synced_at) VALUES (?, ?, ?, ?, ?)', [
        day,
        450,
        start,
        new Date(Date.parse(start) + 450 * 60_000).toISOString(),
        'x',
      ]);
    }
    const bedtime = (await healthReminders(db, date)).find((r) => r.id === 'health.bedtime');
    expect(bedtime).toMatchObject({ schedule: { kind: 'daily' }, hour: 23, minute: 10 });
    expect(bedtime?.body).toContain('23:40');
    db.close();
  });
});
