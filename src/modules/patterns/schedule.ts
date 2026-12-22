import { type IsoDate, startOfWeek, today, type Weekday } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { latestBulkImport } from '@/core/modules/active-modules';
import { notifyNow } from '@/core/notifications/reminders';
import { coreSettings } from '@/core/settings/core-settings';

import { latestRun, runAndSave } from './repo';
import { patternText } from './strings';

/**
 * Search again when a new week has started since the last search (the
 * weekly discoveries), or when a module imported a big batch of data after
 * it (e.g. a Hevy export).
 */
export function searchDue(
  lastRunAt: string | null,
  now: Date,
  weekStartDay: Weekday,
  bulkImportAt: string | null,
): 'week' | 'import' | null {
  if (lastRunAt === null) return 'week';
  const day: IsoDate = today(now);
  if (today(new Date(lastRunAt)) < startOfWeek(day, weekStartDay)) return 'week';
  if (bulkImportAt !== null && bulkImportAt > lastRunAt) return 'import';
  return null;
}

/** Runs from onForeground: searches when due, and tells when it found something new. */
export async function searchIfDue(db: Db, now: Date = new Date()): Promise<void> {
  const [last, core, imported] = await Promise.all([latestRun(db), coreSettings.load(db), latestBulkImport(db)]);
  if (!searchDue(last?.runAt ?? null, now, core.weekStartDay, imported)) return;
  const run = await runAndSave(db, now);
  if (run.newFindings > 0) {
    await notifyNow(db, {
      title: patternText.notification.title,
      body: patternText.notification.body(run.newFindings),
      route: '/discoveries',
    });
  }
}
