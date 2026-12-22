import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import type { AppModule, QuickLog } from '@/core/modules/types';
import { useFeatures } from '@/core/settings/core-settings-context';
import { backChevron, Icon } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { type ColorName, radius, spacing, ThemeTint, type Tint, touchTarget, useTheme } from '@/core/ui/theme';

import { loadQuickLogs, loggable, type QuickLogNow, quickLogsOf, quickLogTables } from './quick-logs';

/** A form takes the color of the tab its number lives on. */
const FORM_TINTS: Partial<Record<ColorName, Tint>> = { energy: 'food', training: 'gym' };

const SLIDE = { duration: 240, easing: Easing.out(Easing.cubic) };

const close = () => (router.canGoBack() ? router.back() : router.replace('/today'));

/**
 * Up from below the screen. Not with `entering`: that animates to a place
 * measured at the start, and a form that has its data a moment later is
 * taller by then, so the sheet would stop half open.
 */
function useSlideUp() {
  const { height } = useWindowDimensions();
  const below = useSharedValue(height);
  useEffect(() => below.set(withTiming(0, SLIDE)), [below]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: below.get() }] }));
}

/**
 * The logging sheet, over any screen: everything that can be written down by
 * hand, and each one's form in the same place. `?item=weight` opens straight
 * on that form (a plate on the day's bar, a reminder).
 */
export function LogSheet({ modules }: { modules: readonly AppModule[] }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { item } = useLocalSearchParams<{ item?: string }>();
  const logs = loggable(quickLogsOf(modules, useFeatures()));
  const chosen = logs.find((l) => l.id === item && l.Form);
  const Form = chosen?.Form;
  const slide = useSlideUp();

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <Pressable accessibilityRole="button" accessibilityLabel={coreText.log.close} onPress={close} style={styles.backdrop} />
      <Animated.View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg }, slide]}>
        <View style={styles.header}>
          {chosen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={coreText.log.back}
              onPress={() => router.setParams({ item: undefined })}
              style={styles.headerButton}>
              <Icon name={backChevron} size={26} color={colors.textMuted} />
            </Pressable>
          ) : null}
          <AppText variant="heading" style={[styles.title, !chosen && styles.titleAlone]}>
            {chosen?.label ?? coreText.log.title}
          </AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={coreText.log.close} onPress={close} style={styles.headerButton}>
            <Icon name="close" size={24} color={colors.textMuted} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} style={styles.scroll}>
          {chosen && Form ? (
            <ThemeTint value={FORM_TINTS[chosen.color] ?? 'body'}>
              <Form onDone={close} />
            </ThemeTint>
          ) : (
            <Choices logs={logs} />
          )}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function Choices({ logs }: { logs: readonly QuickLog[] }) {
  const date = today();
  const { data } = useDbQuery(quickLogTables(logs), (db) => loadQuickLogs(db, logs, date), `${date}|${logs.map((l) => l.id).join()}`);
  return (
    <View style={styles.grid}>
      {(data ?? []).map((item) => (
        <Choice key={item.log.id} item={item} />
      ))}
    </View>
  );
}

function Choice({ item: { log, state } }: { item: QuickLogNow }) {
  const db = useDb();
  const { colors } = useTheme();
  const hue = colors[log.color];
  const on = state.status === 'logged';
  const open = () => {
    if (log.toggle) void log.toggle(db, today());
    else if (log.Form) router.setParams({ item: log.id });
    else if (log.href) router.replace(log.href);
  };
  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      style={({ pressed }) => [styles.choice, { backgroundColor: pressed ? colors.surfaceRaised : colors.surfaceMuted }]}>
      {/* The same plate as on the bar: outlined until logged. */}
      <View style={[styles.disc, on ? { backgroundColor: hue, borderColor: hue } : { borderColor: hue }]}>
        <Icon name={log.icon} size={22} color={on ? colors.onPlate : hue} />
      </View>
      <View style={styles.flex}>
        <AppText variant="cardTitle" numberOfLines={1}>
          {log.label}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {state.detail ?? state.value ?? coreText.log.notYet}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  flex: { flex: 1 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { maxHeight: '88%', borderTopStartRadius: 28, borderTopEndRadius: 28, paddingTop: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm },
  headerButton: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
  titleAlone: { paddingStart: spacing.md },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: spacing.xl - 4, paddingTop: spacing.xs, paddingBottom: spacing.sm, gap: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 2 },
  choice: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 76,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  disc: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
