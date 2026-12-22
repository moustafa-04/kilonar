import { Stack } from 'expo-router';

import { coreText } from '@/core/i18n/strings';
import { RemindersScreen } from '@/core/notifications/reminders-screen';

export default function Reminders() {
  return (
    <>
      <Stack.Screen options={{ title: coreText.reminders.title }} />
      <RemindersScreen />
    </>
  );
}
