import { defineSettings } from '@/core/settings/define-settings';

/** Stored under 'backup.*', which backups themselves never include. */
export const backupSettings = defineSettings('backup', {
  driveEmail: null as string | null,
  lastDriveBackupAt: null as string | null,
  lastDriveError: null as string | null,
  lastFileBackupAt: null as string | null,
});
