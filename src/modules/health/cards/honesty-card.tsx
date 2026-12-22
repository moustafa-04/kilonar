import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatInteger, formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { Pill, type PillTone } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { loadHonesty } from '../honesty-overview';
import type { Accuracy } from '../logic/honesty';
import { healthText } from '../strings';
import { DAILY_LOG, WEEKLY_CHECKINS } from '../tables';

const t = healthText.honesty;
const TONES: Record<Accuracy, PillTone> = { accurate: 'success', fair: 'warning', off: 'danger' };
const kg = (value: number) => formatSigned(value, 2);

/** Reports: did the app's numbers match what happened? Maintenance vs the scale, the pace forecast, the formulas. */
export function HonestyCard() {
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery([DAILY_LOG, WEEKLY_CHECKINS, SETTINGS_TABLE], (db) => loadHonesty(db, date), date);
  if (!data) return null;

  return (
    <Card title={t.title} icon="scale-unbalanced" accent="weight" note={t.method}>
      <View style={styles.section}>
        <View style={styles.header}>
          <AppText variant="label" color="textMuted" style={styles.flex}>
            {t.energyTitle}
          </AppText>
          {data.accuracy ? <Pill label={t.accuracy[data.accuracy]} tone={TONES[data.accuracy]} /> : null}
        </View>
        {data.errorKcal === null ? (
          <AppText color="textMuted">{t.energyWaiting}</AppText>
        ) : (
          <>
            <AppText>{t.energySummary(data.weeks.length, Math.abs(data.errorKcal) < 50 ? null : formatInteger(Math.abs(data.errorKcal)), data.errorKcal > 0)}</AppText>
            <Fold label={t.weekByWeek}>
              {data.weeks.map((w) => (
                <View key={w.weekStart} style={[styles.week, { borderColor: colors.border }]}>
                  <AppText variant="caption" color="textMuted" style={styles.flex}>
                    {t.week(formatShortDate(w.weekStart), formatInteger(w.eatenKcal), formatInteger(w.tdee))}
                  </AppText>
                  <AppText variant="caption">{t.kgPair(kg(w.predictedKg), kg(w.actualKg))}</AppText>
                </View>
              ))}
            </Fold>
          </>
        )}
      </View>

      <View style={styles.section}>
        <AppText variant="label" color="textMuted">
          {t.paceTitle}
        </AppText>
        <AppText color={data.pace ? 'text' : 'textMuted'}>
          {data.pace
            ? t.pace(
                formatShortDate(data.pace.from),
                formatSigned(data.pace.ratePct, 2),
                formatDecimal(data.pace.predictedKg, 1, 1),
                formatDecimal(data.pace.actualKg, 1, 1),
                formatSigned(data.pace.actualKg - data.pace.predictedKg, 1),
              )
            : t.paceWaiting}
        </AppText>
      </View>

      <View style={styles.section}>
        <AppText variant="label" color="textMuted">
          {t.formulaTitle}
        </AppText>
        <AppText color={data.factor === null ? 'textMuted' : 'text'}>
          {data.factor === null
            ? t.formulaWaiting
            : t.formula(formatInteger(Math.abs(data.factor - 1) * 100), data.factor >= 1, formatDecimal(data.factor, 2, 2))}
        </AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  week: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
});
