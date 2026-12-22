import { StyleSheet, View } from 'react-native';

import { monthOf, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDayLong, formatDays, formatDecimal, formatInteger, formatShortDate } from '@/core/i18n/format';
import { useFeatures } from '@/core/settings/core-settings-context';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { BarChart } from '@/core/ui/charts/bar-chart';
import { Fold } from '@/core/ui/fold';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { loadDynamicTdee } from '../dynamic-tdee';
import type { CalibrationCountdown } from '../logic/calibration-countdown';
import { MIN_CALIBRATION_DAYS } from '../logic/energy-model';
import { healthText } from '../strings';
import { ACTIVITY_DAY, DAILY_LOG, MEASUREMENTS, WORKOUT_HR } from '../tables';

const t = healthText.dynamic;
const kcal = healthText.nutrition.kcal;

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <AppText variant={strong ? 'label' : 'body'} color={strong ? 'text' : 'textMuted'} style={styles.flex}>
        {label}
      </AppText>
      <AppText variant="label">{formatInteger(value)}</AppText>
    </View>
  );
}

/** How long until the first calibration, or what it's waiting for. */
function CalibrationStatus({ countdown }: { countdown: CalibrationCountdown | null }) {
  if (countdown?.kind === 'on') {
    return (
      <View style={styles.status}>
        <AppText variant="label" color="warning">
          {t.calibrationIn(formatDays(countdown.daysLeft), formatDayLong(countdown.date))}
        </AppText>
        <AppText variant="caption" color="textMuted">
          {t.calibrationCollected(countdown.collected, MIN_CALIBRATION_DAYS, countdown.countsFrom === null ? null : formatShortDate(countdown.countsFrom))}
        </AppText>
      </View>
    );
  }
  return (
    <AppText variant="caption" color="warning">
      {countdown?.kind === 'stopped' ? t.calibrationStopped[countdown.stream] : t.notCalibrated}
    </AppText>
  );
}

/** Body: expenditure built day by day from BMR, steps, workouts and food, calibrated on the scale. */
export function DynamicTdeeCard() {
  const { colors } = useTheme();
  const gym = useFeatures().includes('gym');
  const date = today();
  const { data } = useDbQuery(
    [DAILY_LOG, ACTIVITY_DAY, WORKOUT_HR, MEASUREMENTS, SETTINGS_TABLE],
    (db) => loadDynamicTdee(db, date),
    date,
  );
  if (!data) return null;

  const measurable = data.days.filter((d) => d.tdee !== null);
  const last = measurable.at(-1);
  const recent = measurable.slice(-7).map((d) => d.tdee ?? 0);
  const shown = data.avg7 ?? (recent.length > 0 ? recent.reduce((s, v) => s + v, 0) / recent.length : null);
  if (shown === null || !last) return null;

  return (
    <Card title={t.title} icon="lightning-bolt-outline" note={t.method}>
      <View>
        <AppText variant="caption" color="textMuted">
          {data.factor !== null ? t.avg7 : t.uncalibratedAvg}
        </AppText>
        <AppText variant="display">
          {formatInteger(shown)}{' '}
          <AppText variant="heading" color="textMuted">
            {kcal}
          </AppText>
        </AppText>
      </View>
      {data.factor !== null && data.adaptive ? (
        <AppText variant="caption" color="textMuted">
          {t.factor(formatDecimal(data.factor, 2, 2), formatDays(data.adaptive.windowDays))}
        </AppText>
      ) : (
        <CalibrationStatus countdown={data.countdown} />
      )}

      <AppText variant="caption" color="textMuted">
        {t.chart}
      </AppText>
      <BarChart
        color={colors.primary}
        height={120}
        formatValue={(v) => (v > 0 ? formatDecimal(v / 1000, 1, 1) + 'k' : '')}
        bars={data.days.slice(-14).map((d) => {
          const { day, month } = monthOf(d.date);
          return { label: `${day}/${month}`, value: d.tdee ?? 0 };
        })}
      />
      <Fold label={t.yesterday(formatShortDate(last.date))}>
        <View style={styles.breakdown}>
        <Line label={t.bmr[last.bmrMethod]} value={last.bmr} />
        <Line label={last.steps !== null ? t.neat(formatInteger(last.steps)) : t.noSteps} value={last.neat ?? 0} />
        {gym || last.exercise > 0 ? (
          <Line
            label={
              last.exerciseSource === 'declared'
                ? t.exerciseDeclared
                : last.exerciseSource === 'usual'
                  ? t.exerciseEstimated(last.workouts)
                  : t.exercise(last.workouts, last.workoutsWithHr)
            }
            value={last.exercise}
          />
        ) : null}
        <Line label={t.tef} value={last.tef} />
        <Line label={t.sum} value={last.raw ?? 0} />
        {data.factor !== null ? <Line label={`${t.calibrated} (×${formatDecimal(data.factor, 2, 2)})`} value={last.tdee ?? 0} strong /> : null}
        </View>
      </Fold>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  status: { gap: spacing.xs },
  breakdown: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
