import Constants from 'expo-constants';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useState } from 'react';

import { RELEASES_URL } from '@/core/app-info';

/**
 * Most updates arrive by themselves. One with new native code is a new APK
 * to download, and without a store nothing else would tell people about it.
 */

const CHECKED_AT = 'newVersionCheckedAt';
const LATEST = 'latestVersion';
const DAY_MS = 86_400_000;

/** "1.2.0" from .../releases/tag/v1.2.0, where the address of the latest release leads. */
export function versionIn(url: string): string | null {
  return /\/releases\/tag\/v?(\d+(?:\.\d+)*)$/.exec(url)?.[1] ?? null;
}

export function isNewer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((v) => v.split('.').map(Number)) as [number[], number[]];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** The released version, when it's newer than the installed one. Asks GitHub once a day at most; without an answer the last one counts. */
export async function findNewVersion(installed: string, now: Date = new Date()): Promise<string | null> {
  const checkedAt = Date.parse((await Storage.getItem(CHECKED_AT)) ?? '');
  if (Number.isNaN(checkedAt) || now.getTime() - checkedAt >= DAY_MS) {
    try {
      const latest = versionIn((await fetch(RELEASES_URL, { method: 'HEAD' })).url);
      await Storage.setItem(CHECKED_AT, now.toISOString());
      if (latest) await Storage.setItem(LATEST, latest);
    } catch {
      // Offline: asked again next time.
    }
  }
  const latest = await Storage.getItem(LATEST);
  return latest !== null && isNewer(latest, installed) ? latest : null;
}

/** The version to download, or null while there is nothing new. */
export function useNewVersion(): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let shown = true;
    void findNewVersion(Constants.expoConfig?.version ?? '0').then((found) => {
      if (shown) setVersion(found);
    });
    return () => {
      shown = false;
    };
  }, []);
  return version;
}
