import { Stack } from 'expo-router';

import { BackupScreen } from '@/core/backup/backup-screen';
import { coreText } from '@/core/i18n/strings';

export default function Backup() {
  return (
    <>
      <Stack.Screen options={{ title: coreText.backup.title }} />
      <BackupScreen />
    </>
  );
}
