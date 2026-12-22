import { Stack } from 'expo-router';

import { ThemeTint } from '@/core/ui/theme';
import { StrengthGoalScreen } from '@/modules/gym/screens/strength-goal-screen';

export default function StrengthGoal() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ThemeTint value="gym">
        <StrengthGoalScreen />
      </ThemeTint>
    </>
  );
}
