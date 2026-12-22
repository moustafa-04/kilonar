import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import type { Db } from '@/core/db/types';
import { formatDays } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Pill } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';

import { createHealthConnectSource, getAvailability, getGrantedTypes, openPlayStore, requestReadAccess } from '../../healthconnect/client';
import { runHealthSync } from '../../healthconnect/sync';
import { ACTIVITY_DAY, DAILY_LOG } from '../../tables';
import { setupText } from '../strings';

const t = setupText.tracking;

type Connection =
  | { kind: 'not_installed' | 'unsupported' | 'ready' | 'reading' | 'refused' }
  | { kind: 'connected'; activityDays: number; foodDays: number }
  | { kind: 'failed'; message: string };

async function read(db: Db): Promise<Connection> {
  await runHealthSync(db, await createHealthConnectSource(), today());
  const [activity, food] = await Promise.all([
    db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${ACTIVITY_DAY}`),
    db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${DAILY_LOG} WHERE kcal IS NOT NULL`),
  ]);
  return { kind: 'connected', activityDays: activity?.n ?? 0, foodDays: food?.n ?? 0 };
}

/** Where it stands: allowed already, there to be allowed, not on the phone, or not possible on it. */
async function look(db: Db): Promise<Connection> {
  const availability = await getAvailability();
  if (availability !== 'available') return { kind: availability };
  return (await getGrantedTypes()).size > 0 ? read(db) : { kind: 'ready' };
}

const failed = (error: unknown): Connection => ({ kind: 'failed', message: error instanceof Error ? error.message : String(error) });

/** Health Connect, asked for where it helps: with it the first target comes from the person's own steps. */
export function ConnectCard({ onConnected }: { onConnected: (on: boolean) => void }) {
  const db = useDb();
  const [now, setNow] = useState<Connection | null>(null);
  const connected = now?.kind === 'connected';

  useEffect(() => {
    let cancelled = false;
    const check = () => look(db).then((next) => !cancelled && setNow(next), (error: unknown) => !cancelled && setNow(failed(error)));
    void check();
    // Back from the store or from Health Connect's own settings.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [db]);
  useEffect(() => onConnected(connected), [connected, onConnected]);

  const connect = async () => {
    try {
      const granted = await requestReadAccess();
      if (granted.size === 0) return setNow({ kind: 'refused' });
      setNow({ kind: 'reading' });
      setNow(await read(db));
    } catch (error) {
      setNow(failed(error));
    }
  };

  return (
    <Card title={t.connectTitle} icon="heart-pulse" right={connected ? <Pill label={t.connected} tone="success" /> : null}>
      <AppText color="textMuted">{t.connectBody}</AppText>
      <Status now={now} connect={() => void connect()} />
    </Card>
  );
}

function Status({ now, connect }: { now: Connection | null; connect: () => void }) {
  switch (now?.kind) {
    case undefined:
      return null;
    case 'connected':
      return (
        <AppText>
          {now.activityDays + now.foodDays === 0
            ? t.foundNothing
            : t.found(formatDays(now.activityDays), now.foodDays > 0 ? formatDays(now.foodDays) : null)}
        </AppText>
      );
    case 'unsupported':
      return (
        <AppText variant="caption" color="textMuted">
          {t.unsupported}
        </AppText>
      );
    case 'not_installed':
      return (
        <>
          <AppText variant="caption" color="textMuted">
            {t.notInstalled}
          </AppText>
          <Button label={t.install} icon="google-play" variant="secondary" onPress={() => void openPlayStore()} />
        </>
      );
    default:
      return (
        <>
          {now?.kind === 'refused' || now?.kind === 'failed' ? (
            <AppText variant="caption" color="warning">
              {now.kind === 'failed' ? now.message : t.refused}
            </AppText>
          ) : null}
          <Button label={now?.kind === 'reading' ? t.connecting : t.connect} icon="link-variant" disabled={now?.kind === 'reading'} onPress={connect} />
        </>
      );
  }
}
