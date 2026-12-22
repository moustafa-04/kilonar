import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDuration, formatInteger, formatNumber, formatTime } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { rangeStatus, SLEEP_TARGET_HOURS } from '../logic/macros';
import { getActivityDay } from '../repo/activity-repo';
import { healthText } from '../strings';
import { ACTIVITY_DAY } from '../tables';

const LRM = '‎';
/** "7:30" for 7.5 hours: short enough to stay on one line under the number. */
const clock = (hours: number) => `${Math.floor(hours)}:${String(Math.round((hours % 1) * 60)).padStart(2, '0')}`;
const SLEEP_TARGET_TEXT = healthText.sleepTarget(clock(SLEEP_TARGET_HOURS.min), clock(SLEEP_TARGET_HOURS.max));

/** Today: steps so far, last night's sleep against 7.5–9 h, and resting heart rate. */
export function ActivityCard() {
  const date = today();
  const { data, loading } = useDbQuery([ACTIVITY_DAY], (db) => getActivityDay(db, date), date);
  const t = healthText.activity;
  if (loading) return null;

  const sleepOk = data?.sleepMin != null && rangeStatus(data.sleepMin / 60, SLEEP_TARGET_HOURS) === 'within';

  return (
    <Card title={t.title} icon="walk" accent="steps">
      {data ? (
        <>
          <View style={styles.row}>
            <Stat label={t.steps} value={data.steps === null ? '—' : formatInteger(data.steps)} />
            <Stat
              label={t.sleep}
              value={data.sleepMin === null ? '—' : formatDuration(data.sleepMin)}
              detail={SLEEP_TARGET_TEXT}
              detailColor={data.sleepMin === null ? 'textMuted' : sleepOk ? 'success' : 'warning'}
            />
            <Stat
              label={t.restingHr}
              value={data.restingHr === null ? '—' : `${formatNumber(data.restingHr, 0)} ${t.bpm}`}
            />
          </View>
          {data.sleepStart && data.sleepEnd ? (
            <AppText variant="caption" color="textMuted">
              {t.sleepWindow(`${LRM}${formatTime(data.sleepStart)}`, `${LRM}${formatTime(data.sleepEnd)}`)}
            </AppText>
          ) : null}
        </>
      ) : (
        <AppText color="textMuted">{t.empty}</AppText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
});
