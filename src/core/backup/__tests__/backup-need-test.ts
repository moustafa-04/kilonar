import { backupNeed } from '../backup-need';

const NOW = new Date('2027-03-01T09:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const NOTHING = { driveEmail: null, lastDriveBackupAt: null, lastDriveError: null, lastFileBackupAt: null };

describe('when a backup is worth bringing up', () => {
  test('not before three weeks of data', () => {
    expect(backupNeed(NOTHING, null, NOW)).toBeNull();
    expect(backupNeed(NOTHING, ago(20), NOW)).toBeNull();
    expect(backupNeed(NOTHING, ago(21), NOW)).toBe('none');
  });

  test('a file lasts two months', () => {
    expect(backupNeed({ ...NOTHING, lastFileBackupAt: ago(59) }, ago(200), NOW)).toBeNull();
    expect(backupNeed({ ...NOTHING, lastFileBackupAt: ago(61) }, ago(200), NOW)).toBe(ago(61));
  });

  test('Drive saves weekly, so three weeks without a copy means it stopped', () => {
    const drive = { ...NOTHING, driveEmail: 'a@example.com' };
    expect(backupNeed({ ...drive, lastDriveBackupAt: ago(8) }, ago(200), NOW)).toBeNull();
    expect(backupNeed({ ...drive, lastDriveBackupAt: ago(22) }, ago(200), NOW)).toBe(ago(22));
    // A file made since is as good.
    expect(backupNeed({ ...drive, lastDriveBackupAt: ago(22), lastFileBackupAt: ago(3) }, ago(200), NOW)).toBeNull();
  });
});
