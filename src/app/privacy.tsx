import { Stack } from 'expo-router';

import { PrivacyScreen } from '@/modules/health/screens/privacy-screen';
import { healthText } from '@/modules/health/strings';

export default function Privacy() {
  return (
    <>
      <Stack.Screen options={{ title: healthText.privacy.title }} />
      <PrivacyScreen />
    </>
  );
}
