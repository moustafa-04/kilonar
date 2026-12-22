import { StyleSheet, View } from 'react-native';

import { formatDecimal, formatNumber, formatSigned } from '@/core/i18n/format';
import { useFeatures } from '@/core/settings/core-settings-context';
import { Sparkline } from '@/core/ui/charts/sparkline';
import { Pill, type PillTone } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { SENTINEL, type Sentinel, type SentinelLevel } from '../logic/sentinel';
import { healthText } from '../strings';

const t = healthText.sentinel;
const TONES: Record<SentinelLevel, PillTone> = { calm: 'success', strained: 'warning', alarm: 'danger' };
const hours = (min: number) => formatDecimal(min / 60, 1, 1);

/** Inside the recovery card: today's resting HR and sleep against the 14 days before, with the advice. */
export function SentinelSection({ sentinel: s }: { sentinel: Sentinel }) {
  const { colors } = useTheme();
  const advices = useFeatures().includes('gym') ? t.advice : t.adviceNoGym;
  // Not one resting HR so far: nothing measures it, and asking for days of it would never end.
  if (!s.ok && s.needDays === SENTINEL.minHistoryDays) return null;
  if (!s.ok) {
    return (
      <View style={[styles.box, { borderColor: colors.border }]}>
        <AppText variant="label" color="textMuted">
          {t.title}
        </AppText>
        <AppText color="textMuted">{s.needDays > 0 ? t.needDays(s.needDays) : t.silent}</AppText>
      </View>
    );
  }

  const d = s.today;
  const lessSleep = d.sleepDeltaMin === null ? '' : hours(Math.abs(d.sleepDeltaMin));
  const advice =
    s.level === 'calm' ? t.calm[s.calm ?? 'both'](lessSleep) : advices[s.level][s.cause ?? 'rhr'](formatNumber(Math.max(0, d.rhrDelta ?? 0)), lessSleep);
  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      <View style={styles.header}>
        <AppText variant="label" color="textMuted" style={styles.flex}>
          {t.title}
        </AppText>
        <Pill label={t.levels[s.level]} tone={TONES[s.level]} />
      </View>
      <View style={styles.row}>
        <View style={styles.col}>
          <AppText variant="caption" color="textMuted">
            {s.yesterday && d.restingHr !== null ? t.rhrYesterday : t.rhr}
          </AppText>
          <AppText variant="heading">
            {d.restingHr === null ? '—' : `${formatNumber(d.restingHr)} ${healthText.activity.bpm}`}
            {d.rhrDelta === null ? '' : ` (${formatSigned(d.rhrDelta)})`}
          </AppText>
          {s.rhrSeries.length > 1 ? <Sparkline values={s.rhrSeries} color={colors.heart} height={36} /> : null}
        </View>
        <View style={styles.col}>
          <AppText variant="caption" color="textMuted">
            {t.sleep}
          </AppText>
          <AppText variant="heading">
            {d.sleepMin === null ? '—' : `${hours(d.sleepMin)} ${t.hours}`}
            {d.sleepDeltaMin === null ? '' : ` (${formatSigned(d.sleepDeltaMin / 60, 1)})`}
          </AppText>
          {s.sleepSeries.length > 1 ? <Sparkline values={s.sleepSeries} color={colors.sleep} height={36} /> : null}
        </View>
      </View>
      <AppText>{advice}</AppText>
      <AppText variant="caption" color="textMuted">
        {t.basis(formatNumber(s.baseline.restingHr, 1), s.baseline.sleepMin === null ? null : hours(s.baseline.sleepMin))}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  col: { flex: 1, gap: 2 },
});
