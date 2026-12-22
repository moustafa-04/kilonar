import { Stack } from 'expo-router';

import { HealthConnectScreen } from '@/modules/health/screens/health-connect-screen';
import { healthText } from '@/modules/health/strings';

export default function HealthConnect() {
  return (
    <>
      <Stack.Screen options={{ title: healthText.healthConnect.title }} />
      <HealthConnectScreen />
    </>
  );
}
