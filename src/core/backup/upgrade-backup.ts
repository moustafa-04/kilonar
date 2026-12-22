import { type Migration, type MigrationSource, CORE_MIGRATIONS, pendingMigrations } from '@/core/db/migrate';
import type { Db } from '@/core/db/types';
import type { AppModule } from '@/core/modules/types';

import { backupTableList, createBackup } from './backup';

/** How many pre-upgrade copies stay on the phone. */
export const KEEP_UPGRADE_BACKUPS = 3;

/** Where the copies are kept; the phone's documents folder in the app, memory in tests. */
export interface UpgradeStore {
  /** File names, any order. */
  list(): string[];
  write(name: string, text: string): Promise<void>;
  remove(name: string): void;
}

const PREFIX = 'before-upgrade-';

export const isUpgradeBackup = (name: string) => name.startsWith(PREFIX) && name.endsWith('.json');

/** Sorts by time as text, so the newest is simply the last name. */
export function upgradeBackupName(now: Date): string {
  return `${PREFIX}${now.toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
}

/** The moment a copy was taken, read from its name. */
export function upgradeBackupTime(name: string): string {
  const stamp = name.slice(PREFIX.length, -'.json'.length);
  return `${stamp.slice(0, 10)}T${stamp.slice(11).replace(/-/g, ':')}Z`;
}

/**
 * Before a schema change on a database that already holds data: a full
 * JSON copy, in the same format as an ordinary backup so it restores the
 * same way. Returns the file name, or null when nothing is about to change.
 */
export async function backupBeforeUpgrade(
  db: Db,
  modules: readonly (MigrationSource & Pick<AppModule, 'backupTables'>)[],
  store: UpgradeStore,
  now: Date = new Date(),
  core: readonly Migration[] = CORE_MIGRATIONS,
): Promise<string | null> {
  const { fresh, pending } = await pendingMigrations(db, modules, core);
  if (fresh || pending.length === 0) return null;

  // Tables the upgrade itself is about to create don't exist yet.
  const existing = new Set(
    (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")).map((r) => r.name),
  );
  const tables = backupTableList(modules).filter((t) => existing.has(t));
  const name = upgradeBackupName(now);
  await store.write(name, JSON.stringify(await createBackup(db, tables, now)));

  const old = store.list().filter(isUpgradeBackup).sort().slice(0, -KEEP_UPGRADE_BACKUPS);
  for (const file of old) store.remove(file);
  return name;
}
