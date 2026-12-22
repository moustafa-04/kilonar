import type { backupSettings } from './backup-settings';

/** The first weeks are soon made up for; from then on a lost phone costs something. */
const WORTH_KEEPING_DAYS = 21;
/** Drive gets a copy every week by itself, so this long without one means it stopped. */
const DRIVE_OLD_DAYS = 21;
const FILE_OLD_DAYS = 60;

type BackupSettings = Awaited<ReturnType<typeof backupSettings.load>>;

const daysSince = (instant: string, now: Date) => (now.getTime() - Date.parse(instant)) / 86_400_000;

/** The time of the newest copy when it's too old, 'none' when there never was one, null when all is well. */
export function backupNeed(settings: BackupSettings, setupDoneAt: string | null, now: Date): string | 'none' | null {
  const copies = [settings.lastDriveBackupAt, settings.lastFileBackupAt].filter((at) => at !== null).sort();
  const newest = copies.at(-1);
  if (newest === undefined) return setupDoneAt !== null && daysSince(setupDoneAt, now) >= WORTH_KEEPING_DAYS ? 'none' : null;
  return daysSince(newest, now) >= (settings.driveEmail ? DRIVE_OLD_DAYS : FILE_OLD_DAYS) ? newest : null;
}
