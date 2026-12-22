import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatDuration, formatInteger } from '@/core/i18n/format';
import type { ReminderDef } from '@/core/notifications/schedule';
import { logPath, sectionPath } from '@/core/today/sections';

import { clockFrom18 } from './format';
import { bedtimeReminderTime, type RegularityRecovery } from './logic/sleep-regularity';
import { loadMeasurementDue } from './measurement-overview';
import { nowOn, ramadanGymReminder, ramadanWaterReminders } from './ramadan-overview';
import { loadSleepRegularity } from './sleep-regularity-overview';
import { healthText } from './strings';

const t = healthText.reminders;
/** Recovery points that are worth quoting: below this, the difference could be noise. */
const MIN_RECOVERY_GAP = 3;

/** Their own numbers when they make the case; plain otherwise. */
function bedtimeBody(usual: string, recovery: RegularityRecovery | null): string {
  const worthIt = recovery !== null && recovery.onSchedule - recovery.offSchedule >= MIN_RECOVERY_GAP;
  return worthIt
    ? t.bedtime.bodyWithRecovery(usual, formatInteger(recovery.onSchedule), formatInteger(recovery.offSchedule))
    : t.bedtime.body(usual);
}

/**
 * Morning weigh-in, the weekly check-in, the next measurement day, half an hour
 * before your usual bedtime, and in Ramadan the water between iftar and suhoor
 * and the gym after the iftar on training days.
 */
export async function healthReminders(db: Db, today: IsoDate): Promise<ReminderDef[]> {
  const [daysUntilDue, sleep, ramadanWater, ramadanGym] = await Promise.all([
    loadMeasurementDue(db, today),
    loadSleepRegularity(db, today),
    ramadanWaterReminders(db, nowOn(today)),
    ramadanGymReminder(db, nowOn(today)),
  ]);
  const measureOn = addDays(today, Math.max(0, daysUntilDue ?? 0));

  return [
    {
      id: 'health.weighIn',
      label: t.weighIn.label,
      title: t.weighIn.title,
      body: t.weighIn.body,
      schedule: { kind: 'daily' },
      hour: 8,
      minute: 0,
      route: logPath('health.weight'),
    },
    {
      id: 'health.checkIn',
      label: t.checkIn.label,
      title: t.checkIn.title,
      body: t.checkIn.body,
      schedule: { kind: 'weekly' },
      hour: 20,
      minute: 0,
      route: sectionPath('food.day'),
    },
    {
      id: 'health.measure',
      label: t.measure.label,
      title: t.measure.title,
      body: t.measure.body,
      schedule: { kind: 'once', date: measureOn },
      hour: 9,
      minute: 0,
      route: '/measurement',
    },
    // Only once there is a usual bedtime to follow; it moves with you, recomputed on every app start.
    ...(sleep.week
      ? [
          {
            id: 'health.bedtime',
            label: t.bedtime.label,
            title: t.bedtime.title,
            body: bedtimeBody(clockFrom18(sleep.week.usualBed), sleep.recovery),
            schedule: { kind: 'daily' as const },
            ...bedtimeReminderTime(sleep.week.usualBed),
            route: sectionPath('body.recovery'),
          },
        ]
      : []),
    // Each slot's next time, tonight's or tomorrow night's: Maghrib moves a minute a day.
    ...ramadanWater.map((w) => {
      const slot = healthText.ramadan.waterSlots[w.kind];
      return {
        id: `health.ramadanWater.${w.kind}`,
        label: healthText.ramadan.reminderLabel(slot),
        title: healthText.ramadan.reminderTitle,
        body: healthText.ramadan.reminderBody(slot, w.ml === null ? null : formatInteger(w.ml)),
        schedule: { kind: 'once' as const, date: w.date },
        hour: w.hour,
        minute: w.minute,
        route: sectionPath('food.day'),
      };
    }),
    // The next training night's gym, after the iftar.
    ...(ramadanGym
      ? [
          {
            id: 'health.ramadanGym',
            label: healthText.ramadan.gymLabel,
            title: healthText.ramadan.gymTitle,
            body: healthText.ramadan.gymBody(formatDuration(ramadanGym.afterMin)),
            schedule: { kind: 'once' as const, date: ramadanGym.date },
            hour: ramadanGym.hour,
            minute: ramadanGym.minute,
            route: sectionPath('gym.workout'),
          },
        ]
      : []),
  ];
}
