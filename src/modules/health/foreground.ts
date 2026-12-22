import { today } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { ensureWeeklyCheckIn } from './checkin';
import { syncIfConnected } from './healthconnect/auto-sync';
import { applyDuePhases } from './phase-plan-overview';

/** On launch and on return to the app: fresh Health Connect data first, then a planned phase due today, then this week's check-in. */
export async function healthOnForeground(db: Db): Promise<void> {
  try {
    await syncIfConnected(db);
  } catch (error) {
    console.warn('Health Connect sync failed', error);
  }
  await applyDuePhases(db, today());
  await ensureWeeklyCheckIn(db, today());
}
