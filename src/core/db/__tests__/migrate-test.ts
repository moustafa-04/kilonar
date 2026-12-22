import { createTestDb } from '@/test-utils/node-db';

import { type Migration, type MigrationSource, readSchemaVersions, runMigrations } from '../migrate';
import type { Db } from '../types';

function table(version: number, name: string): Migration {
  return { version, name, up: (db) => db.exec(`CREATE TABLE ${name} (id INTEGER PRIMARY KEY)`) };
}

async function tableNames(db: Db): Promise<string[]> {
  const rows = await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
  return rows.map((r) => r.name);
}

describe('runMigrations', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(() => {
    db = createTestDb();
  });
  afterEach(() => db.close());

  const health: MigrationSource = { id: 'health', migrations: [table(1, 'daily_log'), table(2, 'measurements')] };

  test('creates core and module tables on a fresh database', async () => {
    const applied = await runMigrations(db, [health]);

    expect(applied).toEqual(['core@1', 'core@2', 'health@1', 'health@2']);
    expect(await tableNames(db)).toEqual(['_module_schema', 'daily_log', 'measurements', 'monthly_reports', 'settings']);
    expect(await readSchemaVersions(db)).toEqual({ core: 2, health: 2 });
  });

  test('running again changes nothing', async () => {
    await runMigrations(db, [health]);
    expect(await runMigrations(db, [health])).toEqual([]);
  });

  test('a module added later only runs its own migrations', async () => {
    await runMigrations(db, [health]);
    const tasks: MigrationSource = { id: 'tasks', migrations: [table(1, 'tasks')] };

    expect(await runMigrations(db, [health, tasks])).toEqual(['tasks@1']);
    expect(await readSchemaVersions(db)).toEqual({ core: 2, health: 2, tasks: 1 });
  });

  test('a new migration appended to a module runs alone', async () => {
    await runMigrations(db, [health]);
    const updated = { ...health, migrations: [...health.migrations, table(3, 'programs')] };

    expect(await runMigrations(db, [updated])).toEqual(['health@3']);
  });

  test('a failing migration rolls everything back', async () => {
    const broken: MigrationSource = {
      id: 'broken',
      migrations: [{ version: 1, name: 'bad', up: (d) => d.exec('CREATE TABLE oops (') }],
    };

    await expect(runMigrations(db, [health, broken])).rejects.toThrow();
    expect(await tableNames(db)).toEqual([]);
    expect((await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(0);
  });

  test('rejects versions that skip a number', async () => {
    const gap: MigrationSource = { id: 'gap', migrations: [table(1, 'a'), table(3, 'b')] };
    await expect(runMigrations(db, [gap])).rejects.toThrow('expected 2');
  });

  test('rejects duplicate module ids', async () => {
    await expect(runMigrations(db, [health, health])).rejects.toThrow('Duplicate module id');
  });

  test('refuses a database newer than the app', async () => {
    await runMigrations(db, [health]);
    const older = { ...health, migrations: health.migrations.slice(0, 1) };
    await expect(runMigrations(db, [older])).rejects.toThrow('newer than this app');
  });
});
