import { Stack, useLocalSearchParams } from 'expo-router';

import { ThemeTint } from '@/core/ui/theme';
import { WorkoutScreen } from '@/modules/gym/screens/workout-screen';

/** /workout goes on with the open workout or starts one; ?from=<start time> repeats an earlier one, ?edit=<start time> changes one. */
export default function Workout() {
  const { from, edit } = useLocalSearchParams<{ from?: string; edit?: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ThemeTint value="gym">
        <WorkoutScreen key={`${from}|${edit}`} from={from} edit={edit} />
      </ThemeTint>
    </>
  );
}
