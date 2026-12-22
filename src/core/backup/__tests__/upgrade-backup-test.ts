import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { parseBackup, restoreBackup } from '../backup';
import {
  backupBeforeUpgrade,
  KEEP_UPGRADE_BACKUPS,
  upgradeBackupName,
  upgradeBackupTime,
  type UpgradeStore,
} from '../upgrade-backup';

const V1 = {
  id: 'notes',
  backupTables: ['notes', 'tags'],
  migrations: [
    {
      version: 1,
      name: 'notes',
      up: (db: { exec(sql: string): Promise<void> }) => db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT)'),
    },
  ],
};
/** Adds a column and a table the old database doesn't have. */
const V2 = {
  ...V1,
  migrations: [
    ...V1.migrations,
    {
      version: 2,
      name: 'tags',
      up: (db: { exec(sql: string): Promise<void> }) =>
        db.exec('ALTER TABLE notes ADD COLUMN tag TEXT; CREATE TABLE tags (id INTEGER PRIMARY KEY)'),
    },
  ],
};

function memoryStore(): UpgradeStore & { files: Map<string, string> } {
  const files = new Map<string, string>();
  return {
    files,
    list: () => [...files.keys()],
    write: async (name, text) => void files.set(name, text),
    remove: (name) => void files.delete(name),
  };
}

describe('backup before an upgrade', () => {
  test('a brand new database has nothing to copy', async () => {
    const db = createTestDb();
    const store = memoryStore();
    expect(await backupBeforeUpgrade(db, [V1], store)).toBeNull();
    expect(store.files.size).toBe(0);
    db.close();
  });

  test('opening the app without a schema change makes no copy', async () => {
    const db = createTestDb();
    await runMigrations(db, [V1]);
    const store = memoryStore();
    expect(await backupBeforeUpgrade(db, [V1], store)).toBeNull();
    db.close();
  });

  test('copies the old data first, and the copy restores into the upgraded app', async () => {
    const db = createTestDb();
    await runMigrations(db, [V1]);
    await db.run("INSERT INTO notes (id, text) VALUES (1, 'قديم'), (2, 'أقدم')");

    const store = memoryStore();
    const now = new Date('2026-12-21T10:05:30Z');
    const name = await backupBeforeUpgrade(db, [V2], store, now);
    expect(name).toBe('before-upgrade-2026-12-21T10-05-30.json');
    expect(upgradeBackupTime(name!)).toBe('2026-12-21T10:05:30Z');

    const copy = parseBackup(store.files.get(name!)!);
    expect(copy.schema.notes).toBe(1);
    expect(copy.tables.notes).toEqual([
      { id: 1, text: 'قديم' },
      { id: 2, text: 'أقدم' },
    ]);
    // The table the upgrade creates isn't there yet, and that is fine.
    expect(copy.tables.tags).toBeUndefined();

    await runMigrations(db, [V2]);
    await db.run('DELETE FROM notes');
    await restoreBackup(db, copy, ['settings', 'monthly_reports', 'notes', 'tags']);
    expect(await db.all('SELECT * FROM notes ORDER BY id')).toEqual([
      { id: 1, text: 'قديم', tag: null },
      { id: 2, text: 'أقدم', tag: null },
    ]);
    db.close();
  });

  test('keeps only the newest copies', async () => {
    const db = createTestDb();
    await runMigrations(db, [V1]);
    const store = memoryStore();
    store.files.set('something-else.json', '');
    for (let day = 1; day <= 5; day++) store.files.set(upgradeBackupName(new Date(`2026-11-0${day}T00:00:00Z`)), '{}');

    const name = await backupBeforeUpgrade(db, [V2], store, new Date('2026-12-21T10:05:30Z'));
    const kept = store.list().filter((f) => f.startsWith('before-upgrade-'));
    expect(kept).toHaveLength(KEEP_UPGRADE_BACKUPS);
    expect(kept).toContain(name);
    expect(store.files.has('something-else.json')).toBe(true);
    db.close();
  });
});
