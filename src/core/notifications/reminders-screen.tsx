import * as Notifications from 'expo-notifications';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import type { Weekday } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import { coreSettings } from '@/core/settings/core-settings';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Icon } from '@/core/ui/icon';
import { Page } from '@/core/ui/page';
import { SwitchRow } from '@/core/ui/switch-row';
import { AppText } from '@/core/ui/text';
import { spacing, touchTarget, useTheme } from '@/core/ui/theme';

import { reminderSettings } from './reminder-settings';
import { loadReminderDefs, syncReminders, turnReminders } from './reminders';
import type { ReminderDef, ReminderOverride } from './schedule';

const t = coreText.reminders;
const pad = (n: number) => String(n).padStart(2, '0');

async function loadScreen(db: Parameters<typeof loadReminderDefs>[0]) {
  const [defs, settings, core, permission] = await Promise.all([
    loadReminderDefs(db),
    reminderSettings.load(db),
    coreSettings.load(db),
    Notifications.getPermissionsAsync(),
  ]);
  return { defs, on: settings.on, overrides: settings.overrides, weekStartDay: core.weekStartDay, granted: permission.granted };
}

/** All reminders on or off, then each one, and its time; changes are scheduled right away. */
export function RemindersScreen() {
  const db = useDb();
  const { data } = useDbQuery([SETTINGS_TABLE], loadScreen);
  const [granted, setGranted] = useState<boolean | null>(null);
  if (!data) return null;
  const allowed = granted ?? data.granted;

  const save = async (id: string, override: ReminderOverride) => {
    await reminderSettings.save(db, 'overrides', { ...data.overrides, [id]: override });
    setGranted(await syncReminders(db, true));
  };
  const turn = async (on: boolean) => {
    setGranted(await turnReminders(db, on));
    await syncReminders(db);
  };

  return (
    <Page>
      <Card>
        <SwitchRow title={t.all} subtitle={t.allHint} value={data.on} onChange={(on) => void turn(on)} />
        {/* Refused by the phone: just now, or since they were turned on. */}
        {(data.on || granted === false) && !allowed ? (
          <>
            <AppText color="warning">{t.denied}</AppText>
            <Button label={t.allow} icon="bell-outline" onPress={() => void turn(true)} />
          </>
        ) : null}
      </Card>
      {data.on ? (
        <Card icon="bell-outline" title={t.each}>
          {data.defs.map((def) => (
            <ReminderRow
              key={def.id}
              def={def}
              override={data.overrides[def.id]}
              weekStartDay={data.weekStartDay}
              onChange={(o) => void save(def.id, o)}
            />
          ))}
          <AppText variant="caption" color="textMuted">
            {t.hint}
          </AppText>
        </Card>
      ) : null}
    </Page>
  );
}

function ReminderRow({
  def,
  override,
  weekStartDay,
  onChange,
}: {
  def: ReminderDef;
  override: ReminderOverride | undefined;
  weekStartDay: Weekday;
  onChange: (o: ReminderOverride) => void;
}) {
  const { colors } = useTheme();
  const current: ReminderOverride = override ?? { enabled: true, hour: def.hour, minute: def.minute };
  const shift = (minutes: number) => {
    const total = (current.hour * 60 + current.minute + minutes + 1440) % 1440;
    onChange({ ...current, hour: Math.floor(total / 60), minute: total % 60 });
  };
  const when =
    def.schedule.kind === 'daily'
      ? t.schedules.daily
      : def.schedule.kind === 'weekly'
        ? t.schedules.weekly(coreText.weekdays[def.schedule.weekday ?? weekStartDay])
        : t.schedules.once;

  return (
    <View style={[styles.row, { borderColor: colors.border }]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText>{def.label}</AppText>
          <AppText variant="caption" color="textMuted">
            {when}
          </AppText>
        </View>
        <Switch
          value={current.enabled}
          onValueChange={(enabled) => onChange({ ...current, enabled })}
          trackColor={{ true: colors.primary, false: colors.border }}
          accessibilityLabel={def.label}
        />
      </View>
      {current.enabled ? (
        <View style={styles.time}>
          <TimeButton icon="minus" label={t.earlier} onPress={() => shift(-15)} />
          <AppText variant="heading" style={styles.clock}>
            {`${pad(current.hour)}:${pad(current.minute)}`}
          </AppText>
          <TimeButton icon="plus" label={t.later} onPress={() => shift(15)} />
        </View>
      ) : null}
    </View>
  );
}

function TimeButton({ icon, label, onPress }: { icon: 'minus' | 'plus'; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.timeButton, { backgroundColor: colors.surfaceMuted }]}>
      <Icon name={icon} size={22} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  time: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, alignSelf: 'center' },
  clock: { minWidth: 72, textAlign: 'center', writingDirection: 'ltr' },
  timeButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
