import { addDays, type IsoDate, monthOf, toIsoDate, type Weekday } from '@/core/dates';

/** When a reminder repeats. 'weekly' follows the week-start setting (e.g. Saturday) unless it names a day. */
export type ReminderSchedule = { kind: 'daily' } | { kind: 'weekly'; weekday?: Weekday } | { kind: 'once'; date: IsoDate };

/** A reminder a module offers. Users can switch it off or change its time. */
export interface ReminderDef {
  id: string;
  /** Name in the reminders settings list. */
  label: string;
  title: string;
  body: string;
  schedule: ReminderSchedule;
  hour: number;
  minute: number;
  /** Screen to open when the notification is tapped. */
  route: string;
  /**
   * A body with real numbers, used only when the next firing is on or before
   * `until`. A notification can't recompute itself when it fires, so past
   * that day it falls back to `body` instead of showing old numbers as new.
   */
  fresh?: { body: string; until: IsoDate };
}

export interface ReminderOverride {
  enabled: boolean;
  hour: number;
  minute: number;
}

export type PlannedTrigger =
  | { kind: 'daily'; hour: number; minute: number }
  | { kind: 'weekly'; weekday: Weekday; hour: number; minute: number }
  | { kind: 'date'; date: Date };

export interface PlannedReminder {
  id: string;
  title: string;
  body: string;
  route: string;
  trigger: PlannedTrigger;
}

/** A one-off reminder that's already due fires at its time today, or tomorrow if that has passed. */
function onceDate(date: IsoDate, hour: number, minute: number, now: Date): Date {
  const at = (d: IsoDate) => {
    const { year, month, day } = monthOf(d);
    return new Date(year, month - 1, day, hour, minute);
  };
  const due = at(date);
  if (due > now) return due;
  const today = at(toIsoDate(now));
  return today > now ? today : at(addDays(toIsoDate(now), 1));
}

/** The next time a weekly reminder fires. */
export function nextWeekly(weekday: Weekday, hour: number, minute: number, now: Date): Date {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
  const daysAhead = (weekday - now.getDay() + 7) % 7;
  at.setDate(at.getDate() + daysAhead);
  if (at <= now) at.setDate(at.getDate() + 7);
  return at;
}

/** What to schedule: every enabled reminder with the user's time. */
export function planReminders(
  defs: readonly ReminderDef[],
  overrides: Readonly<Record<string, ReminderOverride>>,
  weekStartDay: Weekday,
  now: Date,
): PlannedReminder[] {
  return defs.flatMap((def) => {
    const o = overrides[def.id];
    if (o && !o.enabled) return [];
    const hour = o?.hour ?? def.hour;
    const minute = o?.minute ?? def.minute;
    const trigger: PlannedTrigger =
      def.schedule.kind === 'daily'
        ? { kind: 'daily', hour, minute }
        : def.schedule.kind === 'weekly'
          ? { kind: 'weekly', weekday: def.schedule.weekday ?? weekStartDay, hour, minute }
          : { kind: 'date', date: onceDate(def.schedule.date, hour, minute, now) };
    const stillFresh =
      def.fresh && trigger.kind === 'weekly' && toIsoDate(nextWeekly(trigger.weekday, hour, minute, now)) <= def.fresh.until;
    return [{ id: def.id, title: def.title, body: stillFresh && def.fresh ? def.fresh.body : def.body, route: def.route, trigger }];
  });
}
