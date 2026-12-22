import { Stack, useLocalSearchParams } from 'expo-router';

import { ThemeTint } from '@/core/ui/theme';
import { ImportScreen } from '@/modules/gym/screens/import-screen';
import { gymText } from '@/modules/gym/strings';

/** /gym-import?uri=…&name=… — opened from the file picker or Hevy's share sheet. */
export default function GymImport() {
  const { uri, name } = useLocalSearchParams<{ uri?: string; name?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: gymText.import.title }} />
      <ThemeTint value="gym">
        <ImportScreen key={uri} uri={uri} name={name} />
      </ThemeTint>
    </>
  );
}
