import * as Linking from 'expo-linking';
import { router } from 'expo-router';

import { RELEASES_URL } from '@/core/app-info';
import { backupNeed } from '@/core/backup/backup-need';
import { backupSettings } from '@/core/backup/backup-settings';
import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatShortDate } from '@/core/i18n/format';
import { coreText } from '@/core/i18n/strings';
import { useCoreSettings } from '@/core/settings/core-settings-context';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { ListRow } from '@/core/ui/list-row';
import { useNewVersion } from '@/core/updates/new-version';

const t = coreText.notices;

/** What the app itself needs, not the day: a new version to download, a backup. Nothing most days. */
export function NoticesCard() {
  const { setupDoneAt } = useCoreSettings();
  const { data: backups } = useDbQuery([SETTINGS_TABLE], (db) => backupSettings.load(db));
  const version = useNewVersion();
  const need = backups ? backupNeed(backups, setupDoneAt, new Date()) : null;
  if (version === null && need === null) return null;

  return (
    <Card>
      {version === null ? null : (
        <ListRow icon="download" title={t.newVersion(version)} subtitle={t.newVersionHint} onPress={() => void Linking.openURL(RELEASES_URL)} />
      )}
      {need === null ? null : (
        <ListRow
          icon="backup-restore"
          title={need === 'none' ? t.noBackup : t.oldBackup(formatShortDate(today(new Date(need))))}
          subtitle={need === 'none' ? t.noBackupHint : t.oldBackupHint}
          onPress={() => router.push('/backup')}
        />
      )}
    </Card>
  );
}
