import type { SQLiteDatabase } from 'expo-sqlite';

import type { Db, SqlValue } from './types';

export function createExpoDb(database: SQLiteDatabase, inTransaction = false): Db {
  return {
    exec: (sql) => database.execAsync(sql),
    run: (sql, params: SqlValue[] = []) => database.runAsync(sql, params),
    all: <T>(sql: string, params: SqlValue[] = []) => database.getAllAsync<T>(sql, params),
    first: <T>(sql: string, params: SqlValue[] = []) => database.getFirstAsync<T>(sql, params),
    async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
      if (inTransaction) return fn(this);
      let result: T | undefined;
      // Exclusive: unrelated queries running at the same time can't leak into this transaction.
      await database.withExclusiveTransactionAsync(async (txn) => {
        result = await fn(createExpoDb(txn, true));
      });
      return result as T;
    },
  };
}
