import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import { formatInteger, formatShortDate, formatTime, listText } from '@/core/i18n/format';
import { getActiveModules } from '@/core/modules/active-modules';
import { useCoreSettings } from '@/core/settings/core-settings-context';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ListRow } from '@/core/ui/list-row';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { BackupError, type BackupFile, backupTableList, restoreBackup } from './backup';
import { backupSettings } from './backup-settings';
import {
  backupToDrive,
  connectDrive,
  disconnectDrive,
  type DriveBackup,
  DriveError,
  downloadDriveBackup,
  listDriveBackups,
} from './drive';
import { exportBackupFile, pickBackupFile } from './file-backup';
import { upgradeBackupTime } from './upgrade-backup';
import { listUpgradeBackups, readUpgradeBackup, shareUpgradeBackup } from './upgrade-store';

const t = coreText.backup;
const when = (instant: string) => listText([formatShortDate(today(new Date(instant))), formatTime(instant)]);

function message(error: unknown): string {
  if ((error instanceof DriveError || error instanceof BackupError) && error.code) return t.errors[error.code];
  return error instanceof Error ? error.message : String(error);
}

/** Saves everything to a file or to Drive, and brings it back. Opened from the first-run setup it only brings back: there is nothing to save yet. */
export function BackupScreen() {
  const db = useDb();
  const setupDone = useCoreSettings().setupDoneAt !== null;
  const [fromSetup] = useState(!setupDone);
  const { data: settings } = useDbQuery([SETTINGS_TABLE], (d) => backupSettings.load(d));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveBackup[] | null>(null);
  const [upgradeFiles] = useState(listUpgradeBackups);

  // A backup restored from the setup brings its answers with it, and the setup's page is gone: on to the app.
  useEffect(() => {
    if (fromSetup && setupDone) router.replace('/today');
  }, [fromSetup, setupDone]);

  const run = async (task: () => Promise<string | void>) => {
    setBusy(true);
    setStatus(null);
    try {
      const text = await task();
      if (text) setStatus({ text, ok: true });
    } catch (error) {
      setStatus({ text: message(error), ok: false });
    } finally {
      setBusy(false);
    }
  };

  /** Restoring replaces everything, so it always asks first. */
  const confirmRestore = (backup: BackupFile) =>
    Alert.alert(t.confirmTitle, t.confirmBody(when(backup.createdAt)), [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.confirm,
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            const result = await restoreBackup(db, backup, backupTableList(getActiveModules()));
            // What was restored is a copy too: no need to ask for one yet.
            await backupSettings.save(db, 'lastFileBackupAt', backup.createdAt);
            return t.restored(formatInteger(result.rows));
          }),
      },
    ]);

  const openUpgradeBackup = (name: string) =>
    Alert.alert(when(upgradeBackupTime(name)), t.upgradeChoice, [
      { text: t.cancel, style: 'cancel' },
      { text: t.share, onPress: () => void run(() => shareUpgradeBackup(name)) },
      { text: t.restore, onPress: () => void run(async () => confirmRestore(await readUpgradeBackup(name))) },
    ]);

  return (
    <Page>
      <Card title={t.file} icon="file-document-outline">
        <AppText variant="caption" color="textMuted">
          {t.fileHint}
        </AppText>
        {setupDone ? (
          <Button label={t.export} icon="export-variant" disabled={busy} onPress={() => void run(() => exportBackupFile(db))} />
        ) : null}
        <Button
          label={t.import}
          icon="backup-restore"
          variant={setupDone ? 'secondary' : 'primary'}
          disabled={busy}
          onPress={() =>
            void run(async () => {
              const backup = await pickBackupFile();
              if (backup) confirmRestore(backup);
            })
          }
        />
      </Card>

      <Card title={t.drive} icon="google-drive">
        <AppText variant="caption" color="textMuted">
          {t.driveHint}
        </AppText>
        {settings?.driveEmail ? (
          <>
            <AppText>{t.connected(settings.driveEmail)}</AppText>
            {setupDone ? (
              <AppText variant="caption" color="textMuted">
                {settings.lastDriveBackupAt ? t.lastBackup(when(settings.lastDriveBackupAt)) : t.never}
              </AppText>
            ) : null}
            {settings.lastDriveError ? (
              <AppText variant="caption" color="danger">
                {t.lastError(settings.lastDriveError)}
              </AppText>
            ) : null}
            {setupDone ? (
              <Button
                label={t.backupNow}
                icon="cloud-upload-outline"
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    await backupToDrive(db);
                    setDriveFiles(await listDriveBackups());
                    return t.done;
                  })
                }
              />
            ) : null}
            <Button
              label={t.driveBackups}
              icon="cloud-download-outline"
              variant="secondary"
              disabled={busy}
              onPress={() => void run(async () => setDriveFiles(await listDriveBackups()))}
            />
            {driveFiles?.length === 0 ? <AppText color="textMuted">{t.driveEmpty}</AppText> : null}
            {driveFiles?.map((f) => (
              <ListRow
                key={f.id}
                icon="file-cloud-outline"
                title={when(f.createdTime)}
                subtitle={`${formatInteger(f.size / 1024)} KB`}
                onPress={() => void run(async () => confirmRestore(await downloadDriveBackup(f.id)))}
              />
            ))}
            <Button label={t.disconnect} icon="logout" variant="secondary" disabled={busy} onPress={() => void run(() => disconnectDrive(db))} />
          </>
        ) : (
          <Button
            label={t.connect}
            icon="google"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                if (!(await connectDrive(db))) return;
                if (setupDone) await backupToDrive(db);
                else setDriveFiles(await listDriveBackups());
              })
            }
          />
        )}
      </Card>

      {upgradeFiles.length > 0 ? (
        <Card title={t.upgrade} icon="shield-check-outline">
          <AppText variant="caption" color="textMuted">
            {t.upgradeHint}
          </AppText>
          {upgradeFiles.map((name) => (
            <ListRow
              key={name}
              icon="file-clock-outline"
              title={when(upgradeBackupTime(name))}
              onPress={busy ? undefined : () => openUpgradeBackup(name)}
            />
          ))}
        </Card>
      ) : null}

      {busy ? <AppText color="textMuted">{t.working}</AppText> : null}
      {status ? (
        <View style={styles.status}>
          <AppText color={status.ok ? 'success' : 'danger'}>{status.text}</AppText>
        </View>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  status: { paddingHorizontal: spacing.xs },
});
