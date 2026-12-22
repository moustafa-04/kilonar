import { Stack } from 'expo-router';

import { PhasePlanScreen } from '@/modules/health/screens/phase-plan-screen';
import { healthText } from '@/modules/health/strings';

export default function Phases() {
  return (
    <>
      <Stack.Screen options={{ title: healthText.phasePlan.title }} />
      <PhasePlanScreen />
    </>
  );
}
