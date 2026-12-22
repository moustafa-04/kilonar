import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatInteger, listText } from '@/core/i18n/format';
import { coreText } from '@/core/i18n/strings';
import type { AppModule } from '@/core/modules/types';
import { useFeatures } from '@/core/settings/core-settings-context';
import { Barbell, plateHeight, useSlideOn } from '@/core/ui/barbell';
import { Icon } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { fonts, radius, spacing, useTheme } from '@/core/ui/theme';

import { barCount, loadQuickLogs, type QuickLogNow, quickLogsOf, quickLogTables } from './quick-logs';
import { logHref } from './sections';

const TALLEST = 136;
/** Room for the name under each plate. */
const LABEL = 28;

/**
 * The day as a bar being loaded: one plate for each thing the day should
 * have in it. An outlined plate isn't logged yet, and tapping it logs it; a
 * solid one is on, with its number. What comes in by itself (sleep, food)
 * waits in grey and loads itself.
 */
export function DayBar({ modules }: { modules: readonly AppModule[] }) {
  const date = today();
  const logs = quickLogsOf(modules, useFeatures()).filter((l) => l.plate);
  const { data } = useDbQuery(quickLogTables(logs), (db) => loadQuickLogs(db, logs, date), `${date}|${logs.map((l) => l.id).join()}`);
  const { on, all } = barCount(data ?? []);
  const full = all > 0 && on === all;

  return (
    <View style={styles.box}>
      <Barbell tallest={TALLEST} below={LABEL}>
        {(data ?? []).map((item, i) => (
          <Plate key={item.log.id} item={item} index={i} />
        ))}
      </Barbell>
      {data ? (
        <View style={styles.caption}>
          <AppText variant="cardTitle">{full ? coreText.today.bar.full : coreText.today.bar.count(formatInteger(on), formatInteger(all))}</AppText>
          {full ? null : (
            <AppText variant="caption" color="textMuted">
              {coreText.today.bar.hint}
            </AppText>
          )}
        </View>
      ) : null}
    </View>
  );
}

function Plate({ item: { log, state }, index }: { item: QuickLogNow; index: number }) {
  const { colors } = useTheme();
  const on = state.status === 'logged';
  const height = plateHeight(index, TALLEST);
  const hue = colors[log.color];
  const slide = useSlideOn(on, index);

  const status = coreText.today.bar[state.status];
  const open = state.status === 'open';
  const ink = on ? colors.onPlate : state.status === 'resting' ? colors.textMuted : hue;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={listText([log.label, status, state.value])}
      onPress={() => router.push(log.href ?? logHref(log.id))}
      style={({ pressed }) => [styles.slot, pressed && { opacity: 0.75 }]}>
      <View style={styles.onBar}>
        <Animated.View
          style={[
            styles.plate,
            { height },
            on
              ? { backgroundColor: hue }
              : open
                ? { backgroundColor: colors.background, borderColor: hue, borderWidth: 2, borderStyle: 'dashed' }
                : { backgroundColor: colors.surfaceMuted },
            slide,
          ]}>
          <Icon name={open ? 'plus' : log.icon} size={open ? 24 : 20} color={ink} />
          {state.value ? (
            <AppText numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: ink }]}>
              {state.value}
            </AppText>
          ) : null}
        </Animated.View>
      </View>
      <AppText variant="caption" color={open ? 'text' : 'textMuted'} numberOfLines={1} adjustsFontSizeToFit style={styles.label}>
        {log.label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  // The name under a plate is part of it, for the thumb too.
  slot: { flex: 1, height: TALLEST + LABEL, justifyContent: 'space-between' },
  onBar: { height: TALLEST, justifyContent: 'center' },
  plate: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  value: { fontFamily: fonts.display, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  label: { textAlign: 'center', fontSize: 12 },
  caption: { gap: 0, paddingTop: spacing.xs, paddingHorizontal: spacing.xs },
});
