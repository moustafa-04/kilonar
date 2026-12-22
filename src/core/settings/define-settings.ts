import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';

export const SETTINGS_TABLE = 'settings';

/**
 * Typed settings for one namespace (a module or core), stored as JSON values
 * in the shared `settings` table under keys like `health.heightCm`.
 * Unset keys fall back to `defaults`, so new settings need no migration.
 */
export function defineSettings<S extends Record<string, unknown>>(namespace: string, defaults: S) {
  const prefix = `${namespace}.`;

  return {
    defaults,

    async load(db: Db): Promise<S> {
      const rows = await db.all<{ key: string; value: string }>(
        `SELECT key, value FROM ${SETTINGS_TABLE} WHERE substr(key, 1, ?) = ?`,
        [prefix.length, prefix],
      );
      const values: Record<string, unknown> = { ...defaults };
      for (const row of rows) {
        const name = row.key.slice(prefix.length);
        if (name in defaults) values[name] = JSON.parse(row.value);
      }
      return values as S;
    },

    async save<K extends keyof S & string>(db: Db, name: K, value: S[K]): Promise<void> {
      await db.run(
        `INSERT INTO ${SETTINGS_TABLE} (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [prefix + name, JSON.stringify(value)],
      );
      notifyTablesChanged(SETTINGS_TABLE);
    },
  };
}
