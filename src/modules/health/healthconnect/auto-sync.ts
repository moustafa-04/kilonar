import { today } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { createHealthConnectSource, getAvailability } from './client';
import { backfillHistory, runHealthSync } from './sync';

/** Syncs quietly (and imports older history once) when Health Connect is installed and at least one type is allowed; otherwise does nothing. */
export async function syncIfConnected(db: Db): Promise<void> {
  if ((await getAvailability()) !== 'available') return;
  const source = await createHealthConnectSource();
  if (source.granted.size === 0) return;
  await runHealthSync(db, source, today());
  // Once: older history, now that the recent days are in.
  await backfillHistory(db, source, today());
}
