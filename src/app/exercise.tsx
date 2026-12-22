import { Stack, useLocalSearchParams } from 'expo-router';

import { ThemeTint } from '@/core/ui/theme';
import { exerciseLabel } from '@/modules/gym/catalog';
import { ExerciseScreen } from '@/modules/gym/screens/exercise-screen';

/** /exercise?name=Lat%20Pulldown%20(Cable): exercise names contain spaces and brackets. */
export default function Exercise() {
  const { name = '' } = useLocalSearchParams<{ name?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: exerciseLabel(name) }} />
      <ThemeTint value="gym">
        <ExerciseScreen name={name} />
      </ThemeTint>
    </>
  );
}
