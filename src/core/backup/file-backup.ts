import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { Db } from '@/core/db/types';
import { getActiveModules } from '@/core/modules/active-modules';

import { type BackupFile, backupFileName, backupTableList, createBackup, parseBackup } from './backup';
import { backupSettings } from './backup-settings';

/** Writes a full backup to a JSON file and opens the share sheet to save or send it. */
export async function exportBackupFile(db: Db): Promise<void> {
  const backup = await createBackup(db, backupTableList(getActiveModules()));
  const file = new File(Paths.cache, backupFileName());
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(backup));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: file.name });
  await backupSettings.save(db, 'lastFileBackupAt', backup.createdAt);
}

/** Lets the user pick a backup file and reads it; null if cancelled. Restoring is a separate, confirmed step. */
export async function pickBackupFile(): Promise<BackupFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? parseBackup(await new File(asset.uri).text()) : null;
}
