import { StyleSheet, View } from 'react-native';

import { monthOf } from '@/core/dates';
import { formatInteger } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { BarChart } from '@/core/ui/charts/bar-chart';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import type { GymOverview } from '../gym-overview';
import { gymText } from '../strings';

const t = gymText.week;

/** Volume section, first: this week so far, and its sets next to the seven weeks before. */
export function WeekCard({ overview }: { overview: GymOverview }) {
  const { colors } = useTheme();
  const week = overview.thisWeek;
  return (
    <Card title={t.title} icon="calendar-week">
      <View style={styles.row}>
        <Stat label={t.days} value={formatInteger(week?.trainingDays ?? 0)} />
        <Stat label={t.sets} value={formatInteger(week?.sets ?? 0)} />
        <Stat label={t.tonnage} value={`${formatInteger(week?.tonnageKg ?? 0)} ${gymText.kg}`} />
      </View>
      <AppText variant="caption" color="textMuted">
        {t.lastWeeks}
      </AppText>
      <BarChart
        height={110}
        color={colors.primary}
        bars={overview.weeks.map((w) => {
          const { day, month } = monthOf(w.weekStart);
          return { label: `${day}/${month}`, value: w.sets };
        })}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
});
