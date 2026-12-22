import { type Href, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatInteger, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { sectionHref } from '@/core/today/sections';
import { Ring } from '@/core/ui/ring';
import { AppText } from '@/core/ui/text';
import { radius, recoveryColor, spacing, useTheme } from '@/core/ui/theme';

import { loadDailyTarget } from '../daily-target-overview';
import { loadRecovery } from '../recovery-overview';
import { healthText } from '../strings';
import { ACTIVITY_DAY, DAILY_LOG, PLANNED_PHASES, PROGRAMS, WEEKLY_CHECKINS, WORKOUT_HR } from '../tables';

const t = healthText.rings;

/** First tab: what the bar can't show — how recovered today is (with something to measure it), and how much is left to eat. */
export function RingsCard() {
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery(
    [DAILY_LOG, ACTIVITY_DAY, WORKOUT_HR, WEEKLY_CHECKINS, PLANNED_PHASES, PROGRAMS, SETTINGS_TABLE],
    async (db) => {
      const [recovery, day] = await Promise.all([loadRecovery(db, date), loadDailyTarget(db, date)]);
      return { measured: recovery.measured, score: recovery.today.score, day };
    },
    date,
  );
  if (!data) return null;

  const { measured, score, day } = data;
  const target = day.balance?.targetKcal ?? null;
  const kcalLeft = target === null ? null : target - (day.eatenKcal ?? 0);
  const proteinLeft = day.proteinMinG === null ? null : day.proteinMinG - (day.proteinG ?? 0);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      {measured ? (
        <Dial
          label={t.recovery}
          href={sectionHref('body.recovery')}
          progress={(score ?? 0) / 100}
          color={score === null ? colors.track : recoveryColor(colors, score)}
          value={score === null ? '—' : `${score}`}
          unit={t.outOf100}
        />
      ) : null}
      <Dial
        label={kcalLeft !== null && kcalLeft < 0 ? t.kcalOver : t.kcalLeft}
        href={sectionHref('food.day')}
        progress={target ? (day.eatenKcal ?? 0) / target : 0}
        color={kcalLeft !== null && kcalLeft < 0 ? colors.warning : colors.energy}
        value={kcalLeft === null ? '—' : formatInteger(Math.abs(kcalLeft))}
        unit={target === null ? healthText.nutrition.kcal : t.of(formatInteger(target))}
      />
      <Dial
        label={t.proteinLeft}
        href={sectionHref('food.day')}
        progress={day.proteinMinG ? (day.proteinG ?? 0) / day.proteinMinG : 0}
        color={proteinLeft !== null && proteinLeft <= 0 ? colors.success : colors.training}
        value={proteinLeft === null ? '—' : formatInteger(Math.max(0, proteinLeft))}
        unit={day.proteinMinG === null ? healthText.nutrition.grams : t.of(formatInteger(day.proteinMinG))}
      />
    </View>
  );
}

function Dial({ label, href, progress, color, value, unit }: { label: string; href: Href; progress: number; color: string; value: string; unit: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={listText([label, `${value} ${unit}`])}
      onPress={() => router.navigate(href)}
      style={({ pressed }) => [styles.dial, pressed && { opacity: 0.7 }]}>
      <Ring progress={progress} color={color} size={92} stroke={8}>
        <AppText variant="heading" style={styles.value}>
          {value}
        </AppText>
        <AppText variant="caption" color="textMuted" style={styles.unit}>
          {unit}
        </AppText>
      </Ring>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', borderRadius: radius.lg, paddingVertical: spacing.lg, paddingHorizontal: spacing.xs },
  dial: { flex: 1, alignItems: 'center', gap: spacing.sm },
  value: { lineHeight: 26 },
  unit: { fontSize: 11, lineHeight: 15 },
});
