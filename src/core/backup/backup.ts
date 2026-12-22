import { notifyTablesChanged } from '@/core/db/events';
import { readSchemaVersions } from '@/core/db/migrate';
import type { Db, SqlValue } from '@/core/db/types';
import { repairGbkArabic } from '@/core/i18n/mojibake';
import type { AppModule } from '@/core/modules/types';

/** Marks a file as this app's; never shown. */
const APP = 'KiloNar';

/** A full copy of the user's data, as one JSON document. */
export interface BackupFile {
  app: typeof APP;
  format: 1;
  createdAt: string;
  /** Schema version per module when the backup was made. */
  schema: Record<string, number>;
  tables: Record<string, Record<string, SqlValue>[]>;
}

/** Core's own tables, before every module's. */
const CORE_TABLES = ['settings', 'monthly_reports'];

/** Backup bookkeeping (e.g. the Drive account) belongs to this phone, not to the data. */
const LOCAL_SETTINGS_PREFIX = 'backup.';

export function backupTableList(modules: readonly Pick<AppModule, 'backupTables'>[]): string[] {
  return [...CORE_TABLES, ...modules.flatMap((m) => m.backupTables ?? [])];
}

export async function createBackup(db: Db, tables: readonly string[], now: Date = new Date()): Promise<BackupFile> {
  const data: BackupFile['tables'] = {};
  for (const table of tables) {
    const rows = await db.all<Record<string, SqlValue>>(`SELECT * FROM ${table}`);
    data[table] =
      table === 'settings' ? rows.filter((r) => !String(r.key).startsWith(LOCAL_SETTINGS_PREFIX)) : rows;
  }
  return { app: APP, format: 1, createdAt: now.toISOString(), schema: await readSchemaVersions(db), tables: data };
}

/** `code` picks the sentence people see (coreText.backup.errors). */
export class BackupError extends Error {
  constructor(
    message: string,
    readonly code: 'notJson' | 'notBackup' | 'newer',
  ) {
    super(message);
  }
}

export function parseBackup(text: string): BackupFile {
  let value: unknown;
  try {
    value = JSON.parse(repairGbkArabic(text));
  } catch {
    throw new BackupError('Not a JSON file', 'notJson');
  }
  const b = value as Partial<BackupFile> | null;
  if (!b || b.app !== APP || b.format !== 1 || typeof b.tables !== 'object' || !b.tables || typeof b.schema !== 'object') {
    throw new BackupError('Not a backup of this app', 'notBackup');
  }
  return b as BackupFile;
}

export interface RestoreResult {
  tables: number;
  rows: number;
}

/**
 * Replaces the data with the backup's, all or nothing. Refuses a backup
 * from a newer app version; an older one restores fine (new columns stay
 * empty). Tables the app doesn't know are skipped.
 */
export async function restoreBackup(db: Db, backup: BackupFile, tables: readonly string[]): Promise<RestoreResult> {
  const current = await readSchemaVersions(db);
  for (const [module, version] of Object.entries(backup.schema)) {
    if (version > (current[module] ?? 0)) throw new BackupError(`Backup is from a newer app version (${module} v${version})`, 'newer');
  }
  const present = tables.filter((t) => Array.isArray(backup.tables[t]));

  const result = await db.transaction(async (tx) => {
    // Children first when clearing, parents first when filling.
    for (const table of [...present].reverse()) {
      if (table === 'settings') {
        await tx.run(`DELETE FROM settings WHERE substr(key, 1, ?) != ?`, [LOCAL_SETTINGS_PREFIX.length, LOCAL_SETTINGS_PREFIX]);
      } else {
        await tx.run(`DELETE FROM ${table}`);
      }
    }
    let rows = 0;
    for (const table of present) {
      const columns = new Set((await tx.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name));
      for (const row of backup.tables[table] ?? []) {
        if (table === 'settings' && String(row.key).startsWith(LOCAL_SETTINGS_PREFIX)) continue;
        const keys = Object.keys(row).filter((k) => columns.has(k));
        if (keys.length === 0) continue;
        await tx.run(
          `INSERT OR REPLACE INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          keys.map((k) => row[k] ?? null),
        );
        rows++;
      }
    }
    return { tables: present.length, rows };
  });

  notifyTablesChanged(...present);
  return result;
}

export function backupFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `kilonar-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}
