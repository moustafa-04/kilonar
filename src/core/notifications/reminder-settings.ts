import { defineSettings } from '@/core/settings/define-settings';

import type { ReminderOverride } from './schedule';

export const reminderSettings = defineSettings('reminders', {
  /** All of them; the setup asks. */
  on: false,
  /** Per reminder id; reminders without an entry use the module's defaults. */
  overrides: {} as Record<string, ReminderOverride>,
});
