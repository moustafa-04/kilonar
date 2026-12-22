import { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';

import type { Db } from '@/core/db/types';
import { getActiveModules } from '@/core/modules/active-modules';

import { type BackupFile, backupFileName, backupTableList, createBackup, parseBackup } from './backup';
import { backupSettings } from './backup-settings';

/**
 * Backups in Google Drive's hidden app folder (appDataFolder): only this
 * app can see them, and it can see nothing else in the account. Needs an
 * Android OAuth client in Google Cloud for the app's package name and
 * signing SHA-1 (see docs/BUILDING.md); without it sign-in fails with
 * DEVELOPER_ERROR and everything else keeps working.
 */

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
export const KEEP_BACKUPS = 8;
const WEEK_MS = 7 * 86_400_000;

let configured = false;
function configure(): void {
  if (configured) return;
  GoogleSignin.configure({ scopes: [SCOPE] });
  configured = true;
}

/** `code` picks the sentence people see (coreText.backup.errors). */
export class DriveError extends Error {
  constructor(
    message: string,
    readonly code?: 'notConfigured' | 'signedOut' | 'network',
  ) {
    super(message);
  }
}

/** Signs in with Google and asks for the app-folder permission. Returns the account email, or null if cancelled. */
export async function connectDrive(db: Db): Promise<string | null> {
  configure();
  try {
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) return null;
    const email = response.data.user.email;
    await backupSettings.save(db, 'driveEmail', email);
    return email;
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) return null;
    // DEVELOPER_ERROR (10): no OAuth client for this package/SHA-1 in Google Cloud.
    if (isErrorWithCode(error) && String(error.code) === '10') {
      throw new DriveError('Google Cloud OAuth client is not set up for this app', 'notConfigured');
    }
    throw error;
  }
}

export async function disconnectDrive(db: Db): Promise<void> {
  configure();
  await GoogleSignin.signOut();
  await backupSettings.save(db, 'driveEmail', null);
}

async function accessToken(): Promise<string> {
  configure();
  const silent = await GoogleSignin.signInSilently();
  if (silent.type !== 'success') throw new DriveError('Not signed in to Google', 'signedOut');
  return (await GoogleSignin.getTokens()).accessToken;
}

async function drive(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    });
  } catch {
    throw new DriveError('No internet connection', 'network');
  }
  if (!response.ok) throw new DriveError(`Google Drive error ${response.status}: ${await response.text()}`);
  return response;
}

export interface DriveBackup {
  id: string;
  name: string;
  createdTime: string;
  size: number;
}

/** Backups in the app folder, newest first. */
export async function listDriveBackups(): Promise<DriveBackup[]> {
  const fields = encodeURIComponent('files(id,name,createdTime,size)');
  const res = await drive(`/files?spaces=appDataFolder&orderBy=createdTime desc&pageSize=100&fields=${fields}`);
  const json = (await res.json()) as { files: { id: string; name: string; createdTime: string; size?: string }[] };
  return json.files.map((f) => ({ ...f, size: Number(f.size ?? 0) }));
}

export async function downloadDriveBackup(id: string): Promise<BackupFile> {
  return parseBackup(await (await drive(`/files/${id}?alt=media`)).text());
}

async function upload(name: string, content: string): Promise<void> {
  const boundary = 'kilonar-backup-boundary';
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  await drive(UPLOAD, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
}

/** Uploads a full backup now, then keeps only the newest KEEP_BACKUPS. */
export async function backupToDrive(db: Db, now: Date = new Date()): Promise<void> {
  try {
    const backup = await createBackup(db, backupTableList(getActiveModules()), now);
    await upload(backupFileName(now), JSON.stringify(backup));
    const old = (await listDriveBackups()).slice(KEEP_BACKUPS);
    for (const file of old) await drive(`/files/${file.id}`, { method: 'DELETE' });
    await backupSettings.save(db, 'lastDriveBackupAt', now.toISOString());
    await backupSettings.save(db, 'lastDriveError', null);
  } catch (error) {
    await backupSettings.save(db, 'lastDriveError', error instanceof Error ? error.message : String(error));
    throw error;
  }
}

/** The weekly automatic backup: runs on app start/resume once 7 days have passed, if Drive is connected. */
export async function weeklyDriveBackupIfDue(db: Db, now: Date = new Date()): Promise<boolean> {
  const settings = await backupSettings.load(db);
  if (!settings.driveEmail) return false;
  const last = settings.lastDriveBackupAt ? Date.parse(settings.lastDriveBackupAt) : 0;
  if (now.getTime() - last < WEEK_MS) return false;
  await backupToDrive(db, now);
  return true;
}
