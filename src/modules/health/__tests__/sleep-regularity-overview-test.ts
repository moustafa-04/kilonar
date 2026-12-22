import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { healthMigrations } from '../migrations';
import { loadSleepRegularity } from '../sleep-regularity-overview';

const END = '2026-10-26';
const at = (date: string, hour: number, minute = 0) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, hour, minute).toISOString();
};

describe('sleep regularity overview', () => {
  test('reads nights from activity_day: steady week, then a late Saturday', async () => {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    for (let i = 0; i < 30; i++) {
      const date = addDays(END, -i);
      const late = i === 2;
      await db.run(
        'INSERT INTO activity_day (date, steps, sleep_min, sleep_start, sleep_end, resting_hr, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [date, 8000, 450, at(addDays(date, -1), late ? 2 : 0, late ? 30 : 10), at(date, late ? 10 : 8, 0), 58, 'x'],
      );
    }
    // A day without sleep data is simply skipped.
    await db.run('UPDATE activity_day SET sleep_start = NULL WHERE date = ?', [addDays(END, -4)]);

    const r = await loadSleepRegularity(db, END);
    expect(r.week?.nights).toBe(6);
    expect(r.week?.usualBed).toBe(370); // 00:10
    expect(r.week?.worst).toMatchObject({ date: addDays(END, -2), bedMin: 510 });
    expect(r.week?.score).toBeLessThan(80);
    expect(r.previousScore).toBe(100);
    db.close();
  });

  test('an empty database gives no score, not an error', async () => {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    expect(await loadSleepRegularity(db, END)).toEqual({ week: null, previousScore: null, recovery: null });
    db.close();
  });
});
