import { Stack } from 'expo-router';

import { ThemeTint } from '@/core/ui/theme';
import { GymSettingsScreen } from '@/modules/gym/screens/gym-settings-screen';
import { gymText } from '@/modules/gym/strings';

export default function GymSettings() {
  return (
    <>
      <Stack.Screen options={{ title: gymText.settings.title }} />
      <ThemeTint value="gym">
        <GymSettingsScreen />
      </ThemeTint>
    </>
  );
}
