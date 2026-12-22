import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatShortDate, formatTime, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Icon } from '@/core/ui/icon';
import { ListRow } from '@/core/ui/list-row';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { NutritionRecordsCheck } from '../components/nutrition-records-check';
import {
  createHealthConnectSource,
  getAvailability,
  getGrantedTypes,
  HEALTH_DATA_TYPES,
  type HealthConnectAvailability,
  openPlayStore,
  openSettings,
  requestReadAccess,
} from '../healthconnect/client';
import { type HealthDataType, runHealthSync } from '../healthconnect/sync';
import { healthSettings } from '../settings';
import { healthText } from '../strings';

const t = healthText.healthConnect;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatInstant(instant: string): string {
  return listText([formatShortDate(today(new Date(instant))), formatTime(instant)]);
}

async function checkHealthConnect(): Promise<{ availability: HealthConnectAvailability; granted: Set<HealthDataType> }> {
  const availability = await getAvailability();
  return { availability, granted: availability === 'available' ? await getGrantedTypes() : new Set() };
}

export function HealthConnectScreen() {
  const db = useDb();
  const { colors } = useTheme();
  const { data: settings } = useDbQuery([SETTINGS_TABLE], (d) => healthSettings.load(d));
  const [availability, setAvailability] = useState<HealthConnectAvailability | null>(null);
  const [granted, setGranted] = useState<ReadonlySet<HealthDataType>>(new Set());
  const [refused, setRefused] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Re-check when coming back from Health Connect's own settings or the Play Store.
  useEffect(() => {
    let cancelled = false;
    const check = () =>
      checkHealthConnect().then(
        (result) => {
          if (cancelled) return;
          setAvailability(result.availability);
          setGranted(result.granted);
        },
        (error: unknown) => !cancelled && setMessage(errorMessage(error)),
      );
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  const syncNow = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      const result = await runHealthSync(db, await createHealthConnectSource(), today());
      setMessage(t.synced(formatDays(result.nutritionDays), formatDays(result.activityDays)));
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setSyncing(false);
    }
  };

  const grant = async () => {
    try {
      const now = await requestReadAccess();
      setGranted(now);
      setRefused(now.size === 0);
      if (now.size > 0) await syncNow();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  };

  const allGranted = HEALTH_DATA_TYPES.every((type) => granted.has(type));

  return (
    <Page>
      <Card title={t.status} icon="heart-pulse">
        <AppText variant="heading">{availability ? t.statuses[availability] : '…'}</AppText>
        {availability === 'not_installed' ? (
          <Button label={t.install} icon="google-play" onPress={() => void openPlayStore()} />
        ) : null}
      </Card>

      {availability === 'available' ? (
        <Card title={t.permissions} icon="shield-check-outline">
          <AppText variant="caption" color="textMuted">
            {t.permissionsHint}
          </AppText>
          {HEALTH_DATA_TYPES.map((type) => (
            <View key={type} style={styles.permission}>
              <Icon
                name={granted.has(type) ? 'check-circle' : 'circle-outline'}
                size={22}
                color={granted.has(type) ? colors.success : colors.textMuted}
              />
              <AppText>{t.types[type]}</AppText>
            </View>
          ))}
          {/* After two refusals Android doesn't ask again. */}
          {refused && granted.size === 0 ? <AppText color="warning">{t.refused}</AppText> : null}
          {!allGranted ? <Button label={t.grant} icon="lock-open-outline" onPress={() => void grant()} /> : null}
          <Button label={t.openSettings} icon="cog-outline" variant="secondary" onPress={openSettings} />
        </Card>
      ) : null}

      {availability === 'available' && granted.size > 0 ? (
        <Card title={t.sync} icon="sync">
          <AppText>{settings?.hcLastSyncAt ? t.lastSync(formatInstant(settings.hcLastSyncAt)) : t.neverSynced}</AppText>
          {settings?.hcLastError ? (
            <AppText variant="caption" color="danger">
              {t.lastError(settings.hcLastError)}
            </AppText>
          ) : null}
          <AppText variant="caption" color="textMuted">
            {t.autoSync}
          </AppText>
          <Button
            label={syncing ? t.syncing : t.syncNow}
            icon="sync"
            disabled={syncing}
            onPress={() => void syncNow()}
          />
        </Card>
      ) : null}

      {message ? <AppText color="textMuted">{message}</AppText> : null}

      {availability === 'available' && granted.has('nutrition') ? <NutritionRecordsCheck /> : null}

      <Card>
        <ListRow
          icon="shield-lock-outline"
          title={healthText.privacy.title}
          onPress={() => router.push('/privacy')}
        />
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  permission: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 32 },
});
