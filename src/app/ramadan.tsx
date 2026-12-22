import { Stack } from 'expo-router';

import { RamadanScreen } from '@/modules/health/screens/ramadan-screen';
import { healthText } from '@/modules/health/strings';

export default function Ramadan() {
  return (
    <>
      <Stack.Screen options={{ title: healthText.ramadan.title }} />
      <RamadanScreen />
    </>
  );
}
