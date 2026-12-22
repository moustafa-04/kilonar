/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import type { Db, SqlValue } from '@/core/db/types';

/**
 * A Db backed by Node's built-in SQLite, for tests. Same SQL dialect as the
 * phone, so migrations and queries are tested for real.
 */
export function createTestDb(): Db & { close(): void } {
  const database = new DatabaseSync(':memory:');
  return { ...wrap(database, false), close: () => database.close() };
}

function wrap(database: DatabaseSync, inTransaction: boolean): Db {
  const db: Db = {
    async exec(sql) {
      database.exec(sql);
    },
    async run(sql, params: SqlValue[] = []) {
      const result = database.prepare(sql).run(...params);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      return database.prepare(sql).all(...params) as T[];
    },
    async first<T>(sql: string, params: SqlValue[] = []) {
      return (database.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
      if (inTransaction) return fn(db);
      database.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(wrap(database, true));
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return db;
}
