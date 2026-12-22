import { addDays, today } from '@/core/dates';
import type { Db } from '@/core/db/types';
import type { ReminderDef } from '@/core/notifications/schedule';

import { lastImportedDay } from './hevy/import';
import { gymSettings } from './settings';
import { gymText } from './strings';
import { GYM_WORKOUTS } from './tables';

/** An import older than this means Hevy isn't how they log anymore. */
const IMPORTS_DAYS = 45;

/** A weekly nudge to export from Hevy, only for someone who does: a recent import, and no workout logged here since. */
export async function gymReminders(db: Db): Promise<ReminderDef[]> {
  const { lastImport } = await gymSettings.load(db);
  const day = lastImport ? lastImportedDay(lastImport) : null;
  if (day === null || day < addDays(today(), -IMPORTS_DAYS)) return [];
  if (await db.first(`SELECT 1 FROM ${GYM_WORKOUTS} WHERE source = 'app' AND date >= ?`, [day])) return [];
  const t = gymText.reminder;
  return [
    {
      id: 'gym.hevyExport',
      label: t.label,
      title: t.title,
      body: t.body,
      schedule: { kind: 'weekly' },
      hour: 20,
      minute: 5,
      route: '/gym-import',
    },
  ];
}
