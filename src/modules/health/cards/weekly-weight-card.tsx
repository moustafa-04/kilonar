import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatNumber, formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { LongList } from '@/core/ui/long-list';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { VerdictPill } from '../components/verdict-pill';
import { programOn } from '../logic/program';
import { type WeekChange, weeklyAverages, weekVerdict, withWeeklyChange } from '../logic/weekly';
import { healthText } from '../strings';
import { CREATINE_TRIALS, DAILY_LOG, MEASUREMENTS, PROGRAMS } from '../tables';
import type { Program } from '../types';
import { loadWeightOverview } from '../weight-overview';

const t = healthText.weekly;
/** This month; the older weeks behind a tap. */
const SHOWN = 4;

/** Body tab, under the chart: each week's average weight, its change, and whether that is on target. */
export function WeeklyWeightCard() {
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery(
    [DAILY_LOG, PROGRAMS, SETTINGS_TABLE, CREATINE_TRIALS, MEASUREMENTS],
    (db) => loadWeightOverview(db, date),
    date,
  );
  if (!data || data.weighIns.length === 0) return null;
  const weeks = withWeeklyChange(weeklyAverages(data.weighIns, data.weekStartDay)).reverse();

  return (
    <Card title={t.title} icon="calendar-week" accent="weight">
      <LongList items={weeks} limit={SHOWN}>
        {(week, i) => (
          <View
            key={week.weekStart}
            style={i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }}>
            <WeekRow week={week} program={programOn(data.programs, week.weekStart)} />
          </View>
        )}
      </LongList>
    </Card>
  );
}

function WeekRow({ week, program }: { week: WeekChange; program: Program | null }) {
  const verdict = weekVerdict(week, program);
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <AppText>{t.weekOf(formatShortDate(week.weekStart))}</AppText>
        {week.days < 7 ? (
          <AppText variant="caption" color="textMuted">
            {formatDays(week.days)}
          </AppText>
        ) : null}
      </View>
      {verdict ? <VerdictPill verdict={verdict} /> : null}
      <View style={styles.numbers}>
        <AppText variant="cardTitle">{formatNumber(week.averageKg, 2)}</AppText>
        {week.deltaKg !== null ? (
          <AppText variant="caption" color="textMuted">
            {formatSigned(week.deltaKg, 2)}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  numbers: { minWidth: 56, alignItems: 'flex-end' },
});
