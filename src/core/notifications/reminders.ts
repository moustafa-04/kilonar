import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import Storage from 'expo-sqlite/kv-store';

import { today } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { coreText } from '@/core/i18n/strings';
import { getActiveModules } from '@/core/modules/active-modules';
import { weeklyReviewReminder } from '@/core/reports/weekly';
import { coreSettings, isShown, loadFeatures } from '@/core/settings/core-settings';

import { reminderSettings } from './reminder-settings';
import { type PlannedTrigger, planReminders, type ReminderDef } from './schedule';

/** The only file that talks to expo-notifications (local reminders, no push). */

const CHANNEL_ID = 'reminders';
/** Kept on the phone, not in the database: a backup restored on another phone hasn't asked there. */
const ASKED_KEY = 'notificationsAsked';

/** Show reminders as banners even while the app is open. Call once at startup. */
export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: coreText.reminders.title,
    importance: AndroidImportance.HIGH,
  });
}

/** True when notifications are allowed. Asks after a tap (`ask`), and on its own only the first time on this phone. */
async function ensurePermission(ask: boolean): Promise<boolean> {
  // Android 13+ only shows the permission prompt once a channel exists.
  await ensureChannel();
  if ((await Notifications.getPermissionsAsync()).granted) return true;
  if (!ask && (await Storage.getItem(ASKED_KEY)) !== null) return false;
  await Storage.setItem(ASKED_KEY, 'yes');
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Turns all reminders on (asking the phone for permission) or off. False when the phone doesn't allow them. */
export async function turnReminders(db: Db, on: boolean): Promise<boolean> {
  if (on && !(await ensurePermission(true))) return false;
  await reminderSettings.save(db, 'on', on);
  return true;
}

/** Every module's reminders as they stand today (e.g. the next measurement date). */
export async function loadReminderDefs(db: Db): Promise<ReminderDef[]> {
  const date = today();
  const features = await loadFeatures(db);
  const modules = getActiveModules().filter((m) => isShown(m, features));
  const [review, ...lists] = await Promise.all([weeklyReviewReminder(db, date), ...modules.map((m) => m.reminders?.(db, date) ?? [])]);
  return [...lists.flat(), review];
}

function toTrigger(t: PlannedTrigger): Notifications.SchedulableNotificationTriggerInput {
  if (t.kind === 'daily') {
    return { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: t.hour, minute: t.minute, channelId: CHANNEL_ID };
  }
  if (t.kind === 'weekly') {
    return {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      // expo-notifications counts 1 = Sunday … 7 = Saturday; ours is 0 = Sunday.
      weekday: t.weekday + 1,
      hour: t.hour,
      minute: t.minute,
      channelId: CHANNEL_ID,
    };
  }
  return { type: Notifications.SchedulableTriggerInputTypes.DATE, date: t.date, channelId: CHANNEL_ID };
}

/**
 * Replaces all scheduled reminders with the current plan. Runs on every
 * app start/resume and after reminder settings change, so a moved
 * measurement date or a new time is always picked up. False when the
 * phone doesn't allow them.
 */
export async function syncReminders(db: Db, askPermission = false): Promise<boolean> {
  const settings = await reminderSettings.load(db);
  if (!settings.on) {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return true;
  }
  if (!(await ensurePermission(askPermission))) return false;
  const [defs, core] = await Promise.all([loadReminderDefs(db), coreSettings.load(db)]);
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of planReminders(defs, settings.overrides, core.weekStartDay, new Date())) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { route: r.route } },
      trigger: toTrigger(r.trigger),
    });
  }
  return true;
}

/**
 * Shows a notification right away (e.g. "3 new patterns"), if reminders are
 * on and allowed; never asks for permission. Tapping opens `route`.
 */
export async function notifyNow(db: Db, content: { title: string; body: string; route: string }): Promise<boolean> {
  if (!(await reminderSettings.load(db)).on) return false;
  await ensureChannel();
  if (!(await Notifications.getPermissionsAsync()).granted) return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: content.title, body: content.body, data: { route: content.route } },
    trigger: { channelId: CHANNEL_ID },
  });
  return true;
}
