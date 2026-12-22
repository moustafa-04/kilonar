export type SqlValue = string | number | null;

export interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

/**
 * The only database API the app talks to. On the phone it wraps expo-sqlite
 * (see expo-db.ts); in tests it wraps Node's built-in `node:sqlite`, so all
 * SQL can be exercised without a device.
 */
export interface Db {
  /** Runs one or more statements without parameters (schema changes). */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<RunResult>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  /**
   * Runs `fn` atomically. Inside `fn`, use only the `tx` handle. Calling
   * `transaction` on `tx` again just reuses the open transaction.
   */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}
