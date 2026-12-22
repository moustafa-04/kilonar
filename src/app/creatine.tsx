import { Stack } from 'expo-router';

import { Page } from '@/core/ui/page';
import { CreatineCard } from '@/modules/health/cards/creatine-card';
import { healthText } from '@/modules/health/strings';

export default function Creatine() {
  return (
    <>
      <Stack.Screen options={{ title: healthText.creatine.title }} />
      <Page>
        <CreatineCard />
      </Page>
    </>
  );
}
