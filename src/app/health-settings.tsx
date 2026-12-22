import { Stack } from 'expo-router';

import { HealthSettingsScreen } from '@/modules/health/screens/health-settings-screen';
import { healthText } from '@/modules/health/strings';

export default function HealthSettings() {
  return (
    <>
      <Stack.Screen options={{ title: healthText.healthSettingsForm.title }} />
      <HealthSettingsScreen />
    </>
  );
}
