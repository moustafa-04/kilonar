import { useEffect, useEffectEvent, useState } from 'react';

import { useDb } from './db-provider';
import { subscribeToTables } from './events';
import type { Db } from './types';

export interface QueryResult<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
}

/**
 * Runs `query` and re-runs it whenever one of `tables` changes (see
 * notifyTablesChanged) or `key` changes. Put every input of the query
 * that can change (a date, an id…) into `key`.
 */
export function useDbQuery<T>(tables: readonly string[], query: (db: Db) => Promise<T>, key = ''): QueryResult<T> {
  const db = useDb();
  const [result, setResult] = useState<QueryResult<T>>({ data: undefined, error: undefined, loading: true });
  const [revision, setRevision] = useState(0);
  const tablesKey = tables.join(',');

  useEffect(() => subscribeToTables(tablesKey.split(','), () => setRevision((r) => r + 1)), [tablesKey]);

  const load = useEffectEvent(() => query(db));

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => !cancelled && setResult({ data, error: undefined, loading: false }),
      (error: unknown) =>
        !cancelled &&
        setResult((prev) => ({
          data: prev.data,
          error: error instanceof Error ? error : new Error(String(error)),
          loading: false,
        })),
    );
    return () => {
      cancelled = true;
    };
  }, [db, revision, key]);

  return result;
}
