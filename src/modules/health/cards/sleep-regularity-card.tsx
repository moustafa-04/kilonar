import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDayLong, formatDuration, formatNumber, formatSigned } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { Pill, type PillTone } from '@/core/ui/pill';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { clockFrom18 } from '../format';
import { type RegularityLevel, regularityLevel } from '../logic/sleep-regularity';
import { loadSleepRegularity } from '../sleep-regularity-overview';
import { healthText } from '../strings';
import { ACTIVITY_DAY, WORKOUT_HR } from '../tables';

const t = healthText.sleepRegularity;
const TONES: Record<RegularityLevel, PillTone> = { regular: 'success', fair: 'warning', irregular: 'danger' };

/** Today: how steady bedtime and wake-up were this week, the night that broke it, and what it does to recovery. */
export function SleepRegularityCard() {
  const date = today();
  const { data } = useDbQuery([ACTIVITY_DAY, WORKOUT_HR], (db) => loadSleepRegularity(db, date), date);
  if (!data) return null;
  const { week, previousScore, recovery } = data;

  if (!week) {
    return (
      <Card title={t.title} icon="bed-clock" accent="sleep">
        <AppText color="textMuted">{t.missing}</AppText>
      </Card>
    );
  }

  const level = regularityLevel(week.score);
  return (
    <Card title={t.title} icon="bed-clock" accent="sleep" note={t.basis} right={<Pill label={t.levels[level]} tone={TONES[level]} />}>
      <View style={styles.row}>
        <Stat
          label={t.score}
          value={`${week.score}`}
          detail={
            previousScore === null ? undefined : t.lastWeek(previousScore, formatSigned(week.score - previousScore))
          }
        />
        <Stat label={t.bedtime} value={clockFrom18(week.usualBed)} detail={`±${formatDuration(week.bedSdMin)}`} />
        <Stat label={t.wake} value={clockFrom18(week.usualWake)} detail={`±${formatDuration(week.wakeSdMin)}`} />
      </View>
      {week.worst ? (
        <AppText>
          {t.worst(
            formatDayLong(week.worst.date),
            clockFrom18(week.worst.bedMin),
            clockFrom18(week.worst.wakeMin),
            formatDuration(week.worst.offMin),
          )}
        </AppText>
      ) : null}
      {recovery ? (
        <AppText color="textMuted">
          {t.recovery(formatNumber(recovery.onSchedule), formatNumber(recovery.offSchedule))}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
});
