import { SQLiteProvider, type SQLiteDatabase, useSQLiteContext } from 'expo-sqlite';
import { type ReactNode, useCallback, useMemo } from 'react';

import { backupBeforeUpgrade } from '@/core/backup/upgrade-backup';
import { upgradeStore } from '@/core/backup/upgrade-store';
import { setActiveModules } from '@/core/modules/active-modules';
import type { AppModule } from '@/core/modules/types';

import { createExpoDb } from './expo-db';
import { runMigrations } from './migrate';
import type { Db } from './types';

const DATABASE_NAME = 'kilonar.db';

/**
 * Opens the database, copies it before any upgrade, migrates every module and runs their `onInit` before
 * rendering children. A failure throws during render, so the root layout's
 * ErrorBoundary shows it.
 */
export function DbProvider({ modules, children }: { modules: readonly AppModule[]; children: ReactNode }) {
  const onInit = useCallback(
    async (database: SQLiteDatabase) => {
      // journal_mode can't change inside a transaction, so set it before migrating.
      await database.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      const db = createExpoDb(database);
      setActiveModules(modules);
      // A failed copy (a full phone, say) must not lock the app: the upgrade
      // itself is all-or-nothing, so the old data is safe either way.
      await backupBeforeUpgrade(db, modules, upgradeStore).catch((error) => console.warn('Backup before upgrade', error));
      await runMigrations(db, modules);
      for (const mod of modules) await mod.onInit?.(db);
    },
    [modules],
  );

  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={onInit}>
      {children}
    </SQLiteProvider>
  );
}

export function useDb(): Db {
  const database = useSQLiteContext();
  return useMemo(() => createExpoDb(database), [database]);
}
