import { useEffect } from 'react';
import { AppState } from 'react-native';

import { weeklyDriveBackupIfDue } from '@/core/backup/drive';
import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { syncReminders } from '@/core/notifications/reminders';
import { ensureLastMonthReport } from '@/core/reports/monthly';

import type { AppModule } from './types';

const MIN_INTERVAL_MS = 60_000;

/** Runs every module's `onForeground`, then reschedules reminders, after launch and on each return. Renders nothing. */
export function ForegroundTasks({ modules }: { modules: readonly AppModule[] }) {
  const db = useDb();

  useEffect(() => {
    let lastRun = 0;
    let running = false;

    const run = async () => {
      if (running || Date.now() - lastRun < MIN_INTERVAL_MS) return;
      running = true;
      lastRun = Date.now();
      for (const mod of modules) {
        try {
          await mod.onForeground?.(db);
        } catch (error) {
          console.warn(`[${mod.id}] onForeground failed`, error);
        }
      }
      try {
        await ensureLastMonthReport(db, today());
      } catch (error) {
        console.warn('Monthly report failed', error);
      }
      try {
        await weeklyDriveBackupIfDue(db);
      } catch (error) {
        console.warn('Drive backup failed', error);
      }
      // After the modules: reminders may depend on what they just updated (e.g. the next measurement date).
      try {
        await syncReminders(db);
      } catch (error) {
        console.warn('Scheduling reminders failed', error);
      }
      running = false;
    };

    void run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => subscription.remove();
  }, [db, modules]);

  return null;
}
