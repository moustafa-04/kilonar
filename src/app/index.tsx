import { Redirect } from 'expo-router';

import { useCoreSettings } from '@/core/settings/core-settings-context';

export default function Index() {
  return <Redirect href={useCoreSettings().setupDoneAt === null ? '/setup' : '/today'} />;
}
