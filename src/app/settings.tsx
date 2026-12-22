import { Stack } from 'expo-router';

import { coreText } from '@/core/i18n/strings';
import { SettingsScreen } from '@/core/settings/settings-screen';
import { modules } from '@/modules';

export default function Settings() {
  return (
    <>
      <Stack.Screen options={{ title: coreText.tabs.settings }} />
      <SettingsScreen modules={modules} />
    </>
  );
}
