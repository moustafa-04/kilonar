import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatNumber, formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { logHref } from '@/core/today/sections';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { DeltaChip } from '@/core/ui/delta-chip';
import { EmptyState } from '@/core/ui/empty-state';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { VerdictPill } from '../components/verdict-pill';
import { WeightChart } from '../components/weight-chart';
import { formatKg } from '../format';
import { healthText } from '../strings';
import { CREATINE_TRIALS, DAILY_LOG, MEASUREMENTS, PROGRAMS } from '../tables';
import { loadWeightOverview } from '../weight-overview';

const t = healthText.weight;
const openLog = () => router.push(logHref('health.weight'));

/** Body tab, first: the trend weight, this morning's weigh-in (or the button for it), and the whole road on one chart. */
export function WeightCard() {
  const date = today();
  const { data } = useDbQuery(
    [DAILY_LOG, PROGRAMS, SETTINGS_TABLE, CREATINE_TRIALS, MEASUREMENTS],
    (db) => loadWeightOverview(db, date),
    date,
  );
  if (!data) return null;

  const latest = data.trend.at(-1);
  if (!latest) {
    return (
      <Card>
        <EmptyState icon="scale-bathroom" title={healthText.weekly.empty} body={t.emptyBody} />
        <Button label={t.logToday} icon="plus" onPress={openLog} />
      </Card>
    );
  }

  return (
    <Card lead>
      <View style={styles.hero}>
        <View style={styles.flex}>
          <AppText variant="caption" color="textMuted">
            {t.trend}
          </AppText>
          <AppText variant="hero">
            {formatNumber(latest.trendKg, 1)}
            <AppText variant="heading" color="textMuted">
              {' '}
              {healthText.kg}
            </AppText>
          </AppText>
        </View>
        <View style={styles.side}>
          {data.verdict ? <VerdictPill verdict={data.verdict} /> : null}
          {data.rate ? (
            <DeltaChip
              value={data.rate.kgPerWeek}
              label={`${formatSigned(data.rate.kgPerWeek, 2)} ${t.perWeek}`}
              good={data.verdict === null ? null : data.verdict === 'on_track'}
            />
          ) : null}
        </View>
      </View>

      {data.todayKg === null ? (
        <Button label={t.logToday} icon="plus" onPress={openLog} />
      ) : (
        <View style={styles.logged}>
          <AppText style={styles.flex}>
            {t.today}{' '}
            <AppText variant="cardTitle">
              {formatKg(data.todayKg)} {healthText.kg}
            </AppText>
            {data.trendChangeKg !== null ? (
              <AppText variant="caption" color="textMuted">
                {`  ${t.trendMoved(formatSigned(data.trendChangeKg, 2))}`}
              </AppText>
            ) : null}
          </AppText>
          <Button label={t.edit} icon="pencil" variant="secondary" onPress={openLog} />
        </View>
      )}
      {data.waterKg > 0 ? (
        <AppText variant="caption" color="textMuted">
          {healthText.creatine.weightNote(formatNumber(data.waterKg, 1))}
        </AppText>
      ) : null}

      {data.judgedFrom !== null && data.rate !== null ? (
        <AppText variant="caption" color="textMuted">
          {t.judgedFrom(formatShortDate(data.judgedFrom))}
        </AppText>
      ) : null}

      <WeightChart overview={data} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  side: { gap: spacing.sm, alignItems: 'flex-end', paddingBottom: spacing.lg },
  logged: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
