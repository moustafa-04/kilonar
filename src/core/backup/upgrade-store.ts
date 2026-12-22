import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { type BackupFile, parseBackup } from './backup';
import { isUpgradeBackup, type UpgradeStore } from './upgrade-backup';

const folder = () => new Directory(Paths.document, 'upgrade-backups');

/** The app's own documents folder: survives updates, needs no permission. */
export const upgradeStore: UpgradeStore = {
  list() {
    const dir = folder();
    return dir.exists ? dir.list().filter((f) => f instanceof File).map((f) => f.name) : [];
  },
  async write(name, text) {
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, name);
    if (file.exists) file.delete();
    file.create();
    await file.write(text);
  },
  remove(name) {
    new File(folder(), name).delete();
  },
};

/** Newest first; empty when the folder can't be read. */
export function listUpgradeBackups(): string[] {
  try {
    return upgradeStore.list().filter(isUpgradeBackup).sort().reverse();
  } catch {
    return [];
  }
}

export async function readUpgradeBackup(name: string): Promise<BackupFile> {
  return parseBackup(await new File(folder(), name).text());
}

export async function shareUpgradeBackup(name: string): Promise<void> {
  await Sharing.shareAsync(new File(folder(), name).uri, { mimeType: 'application/json', dialogTitle: name });
}
