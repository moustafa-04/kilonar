import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';
import { gymMigrations } from '@/modules/gym/migrations';
import { CSV } from '@/modules/gym/__tests__/fixture';
import { importHevy } from '@/modules/gym/hevy/import';
import { parseHevyCsv } from '@/modules/gym/hevy/parse-hevy';
import { healthMigrations } from '@/modules/health/migrations';

import { BackupError, createBackup, parseBackup, restoreBackup } from '../backup';
import { backupSettings } from '../backup-settings';

const MODULES = [
  { id: 'health', migrations: healthMigrations },
  { id: 'gym', migrations: gymMigrations },
];
const TABLES = [
  'settings',
  'monthly_reports',
  'daily_log',
  'measurements',
  'programs',
  'activity_day',
  'weekly_checkins',
  'workout_hr',
  'gym_workouts',
  'gym_sets',
];

async function freshDb() {
  const db = createTestDb();
  await runMigrations(db, MODULES);
  return db;
}

const count = async (db: Awaited<ReturnType<typeof freshDb>>, table: string) =>
  (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? 0;

describe('backup', () => {
  test('a backup restores into an empty app exactly, through JSON', async () => {
    const source = await freshDb();
    await loadSample(source);
    await importHevy(source, parseHevyCsv(CSV));
    await backupSettings.save(source, 'driveEmail', 'me@example.com');

    const json = JSON.stringify(await createBackup(source, TABLES, new Date('2026-10-24T09:00:00Z')));
    const backup = parseBackup(json);
    expect(backup).toMatchObject({ app: 'KiloNar', format: 1, createdAt: '2026-10-24T09:00:00.000Z' });
    expect(backup.tables.daily_log).toHaveLength(21);
    // Phone-specific backup settings are never part of a backup.
    expect(backup.tables.settings?.some((r) => String(r.key).startsWith('backup.'))).toBe(false);

    const target = await freshDb();
    await backupSettings.save(target, 'driveEmail', 'phone@example.com');
    const result = await restoreBackup(target, backup, TABLES);

    for (const table of TABLES.filter((t) => t !== 'settings')) {
      expect(await count(target, table)).toBe(await count(source, table));
    }
    expect(result.rows).toBeGreaterThan(30);
    expect((await backupSettings.load(target)).driveEmail).toBe('phone@example.com');
    source.close();
    target.close();
  });

  test('restore replaces what was there', async () => {
    const db = await freshDb();
    await loadSample(db);
    const backup = await createBackup(db, TABLES);
    await db.run("INSERT INTO daily_log (date, weight_kg, updated_at) VALUES ('2026-11-01', 80, 'x')");

    await restoreBackup(db, backup, TABLES);
    expect(await count(db, 'daily_log')).toBe(21);
    db.close();
  });

  test('refuses a backup from a newer app version and non-backup files', async () => {
    const db = await freshDb();
    const backup = await createBackup(db, TABLES);
    await expect(restoreBackup(db, { ...backup, schema: { ...backup.schema, health: 99 } }, TABLES)).rejects.toThrow(
      'newer app version',
    );
    expect(() => parseBackup('{"hello":1}')).toThrow(BackupError);
    expect(() => parseBackup('not json')).toThrow('Not a JSON file');
    db.close();
  });
});
