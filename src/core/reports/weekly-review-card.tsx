import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import { formatDayLong, formatShortDate } from '@/core/i18n/format';
import { useCoreSettings } from '@/core/settings/core-settings-context';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing, useTheme } from '@/core/ui/theme';

import type { ReportItem } from './types';
import { firstReviewDay, lastReviewDay, loadWeeklyReview } from './weekly';

const TONES: Record<NonNullable<ReportItem['tone']>, ColorName> = {
  success: 'success',
  warning: 'warning',
  neutral: 'text',
};

/** Week section: the last complete week in a few lines, or when the first one will be there; where the weekly notification leads. */
export function WeeklyReviewCard() {
  const { colors } = useTheme();
  const { setupDoneAt, weekStartDay } = useCoreSettings();
  const reviewDay = lastReviewDay(today(), weekStartDay);
  const first = firstReviewDay(setupDoneAt, today(), weekStartDay);
  // Settings change after every Health Connect sync and workout import.
  const { data } = useDbQuery([SETTINGS_TABLE], (db) => loadWeeklyReview(db, reviewDay), reviewDay);
  if (first) {
    return (
      <Card title={coreText.weeklyReview.title} icon="calendar-week">
        <AppText color="textMuted">{coreText.weeklyReview.first(formatDayLong(first))}</AppText>
      </Card>
    );
  }
  if (!data || data.items.length === 0) return null;

  return (
    <Card title={coreText.weeklyReview.title} icon="calendar-week">
      <AppText variant="caption" color="textMuted">
        {coreText.weeklyReview.period(formatShortDate(data.from), formatShortDate(data.to))}
      </AppText>
      {data.items.map((item) => (
        <View key={item.label} style={[styles.item, { borderTopColor: colors.border }]}>
          <View style={styles.line}>
            <AppText style={styles.flex}>{item.label}</AppText>
            <AppText variant="cardTitle" color={TONES[item.tone ?? 'neutral']} style={styles.value}>
              {item.value}
            </AppText>
          </View>
          {item.detail ? (
            <AppText variant="caption" color="textMuted">
              {item.detail}
            </AppText>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  item: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm + 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  value: { maxWidth: '60%', textAlign: 'end' },
});
