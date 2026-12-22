import { Pressable, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatInteger } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { AppText } from '@/core/ui/text';
import { radius, spacing, useTheme } from '@/core/ui/theme';

import { loadHydration } from '../hydration-overview';
import { HYDRATION, litres } from '../logic/hydration';
import { healthSettings } from '../settings';
import { healthText } from '../strings';
import { ACTIVITY_DAY, CREATINE_TRIALS, DAILY_LOG } from '../tables';

const t = healthText.hydration;

/** Food tab: today's water, built from weight, steps and training (and creatine, for those who take it); the parts behind a tap. */
export function HydrationCard() {
  const db = useDb();
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery([DAILY_LOG, ACTIVITY_DAY, CREATINE_TRIALS, SETTINGS_TABLE], (d) => loadHydration(d, date), date);
  if (data === undefined) return null;
  if (data === null) {
    return (
      <Card title={t.title} icon="water-outline" accent="steps">
        <AppText color="textMuted">{t.noWeight}</AppText>
      </Card>
    );
  }

  const h = data.hydration;
  const ml = (value: number) => `${formatInteger(Math.round(value / 10) * 10)} ${t.ml}`;
  return (
    <Card
      title={t.title}
      icon="water-outline"
      accent="steps"
      note={t.noIntake}
      right={<AppText variant="heading">{`${formatDecimal(litres(h.totalMl), 1, 1)} ${t.litres}`}</AppText>}>
      {h.highSodium ? (
        <AppText variant="caption" color="warning">
          {t.highSodium}
        </AppText>
      ) : null}
      <Fold label={t.parts}>
        <View style={styles.parts}>
          <Line label={t.base(formatDecimal(data.weightKg, 1, 1))} value={ml(h.baseMl)} />
          <Line
            label={data.steps === null ? t.noSteps : t.steps(formatInteger(data.steps), formatInteger(HYDRATION.stepsFrom))}
            value={ml(h.stepsMl)}
          />
          {data.gym ? (
            <Line
              label={data.workoutMin === null ? t.rest : h.workoutEstimated ? t.workoutUsual(data.workoutMin) : t.workout(data.workoutMin)}
              value={ml(h.workoutMl)}
            />
          ) : null}
          {data.creatine === null ? null : <Line label={t.creatine} value={ml(h.creatineMl)} />}
        </View>
        {data.creatine === null ? null : (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: data.creatine }}
            onPress={() => void healthSettings.save(db, 'creatineWater', !data.creatine)}
            style={[styles.toggle, { backgroundColor: colors.surfaceMuted }]}>
            <AppText style={styles.flex}>{data.creatine ? t.creatineOn : t.creatineOff}</AppText>
            <AppText variant="caption" color="textMuted">
              {data.creatineAuto ? t.creatineAuto : t.creatineManual}
            </AppText>
          </Pressable>
        )}
      </Fold>
    </Card>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <AppText color="textMuted" style={styles.flex}>
        {label}
      </AppText>
      <AppText variant="label">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  parts: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
});
