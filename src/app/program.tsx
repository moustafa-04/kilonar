import { Stack } from 'expo-router';

import { ProgramScreen } from '@/modules/health/screens/program-screen';
import { healthText } from '@/modules/health/strings';

export default function Program() {
  return (
    <>
      <Stack.Screen options={{ title: healthText.programForm.title }} />
      <ProgramScreen />
    </>
  );
}
