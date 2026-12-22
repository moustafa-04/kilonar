import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDuration, formatNumber, formatSigned } from '@/core/i18n/format';
import { useFeatures } from '@/core/settings/core-settings-context';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { Ring } from '@/core/ui/ring';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { type ColorName, recoveryColor, spacing, useTheme } from '@/core/ui/theme';

import { SentinelSection } from '../components/sentinel-section';
import { type Readiness, readinessFor, type RecoveryReason, recoveryReasons } from '../logic/readiness';
import { loadRecovery } from '../recovery-overview';
import { healthText } from '../strings';
import { ACTIVITY_DAY, WORKOUT_HR } from '../tables';

const t = healthText.recovery;

const LEVELS: Record<Readiness, ColorName> = { peak: 'recoveryHigh', moderate: 'recoveryMid', strained: 'recoveryLow' };

/** The score in words; the advice is about the workout, or about the day for those without the gym. */
function recoveryLevel(score: number, gym: boolean): { label: string; color: ColorName; advice: string } {
  const readiness = readinessFor(score);
  const { label, advice, noGym } = t.readiness[readiness];
  return { label, color: LEVELS[readiness], advice: gym ? advice : noGym };
}

/** "نزل لأنك نمت أقل بـ 1 س، ونبضك أعلى بـ 4 ن/د." */
function reasonSentence(reasons: readonly RecoveryReason[]): string {
  const amount = (r: RecoveryReason) =>
    r.signal === 'sleep'
      ? formatDuration(r.amount)
      : r.signal === 'rhr'
        ? `${formatNumber(r.amount, r.amount < 1 ? 1 : 0)} ${healthText.activity.bpm}`
        : `${formatNumber(r.amount, 1)}%`;
  const [first, ...rest] = reasons;
  if (!first) return '';
  return t.reason(t.reasons[first.signal].first(amount(first)), rest.map((r) => t.reasons[r.signal].next(amount(r))));
}

/** Today: recovery vs your own normal, what it means for today's session, and a deload suggestion when fatigue builds up. */
export function RecoveryCard() {
  const { colors } = useTheme();
  const gym = useFeatures().includes('gym');
  const date = today();
  const { data } = useDbQuery([ACTIVITY_DAY, WORKOUT_HR], (db) => loadRecovery(db, date), date);
  if (!data) return null;
  const { today: r, deload, smartDeload } = data;
  const level = r.score === null ? null : recoveryLevel(r.score, gym);
  const reasons = recoveryReasons(r);
  // A score this week means the normal is known, so what's missing is last night.
  const waiting = data.history.slice(-8).some((h) => h.score !== null);

  return (
    <Card title={t.title} icon="battery-heart-variant" accent="recoveryHigh" note={t.vsNormal}>
      {r.score === null || !level ? (
        <AppText color="textMuted">{waiting ? t.waiting : t.noData}</AppText>
      ) : (
        <>
          <View style={styles.hero}>
            <Ring progress={r.score / 100} color={recoveryColor(colors, r.score)} size={104} stroke={10}>
              <AppText variant="title">{`${r.score}`}</AppText>
            </Ring>
            <View style={styles.flex}>
              <AppText variant="heading" color={level.color}>
                {level.label}
              </AppText>
              <AppText>{level.advice}</AppText>
            </View>
          </View>
          {reasons.length > 0 ? <AppText color="textMuted">{reasonSentence(reasons)}</AppText> : null}
          {r.sleepDeltaMin === null && r.rhrDelta === null ? (
            <AppText variant="caption" color="textMuted">
              {t.trainingOnly}
            </AppText>
          ) : null}
          <View style={styles.row}>
            <Stat
              label={t.sleep}
              value={r.sleepDeltaMin === null ? '—' : `${formatSigned(r.sleepDeltaMin)} ${t.minutes}`}
            />
            <Stat
              label={t.rhr}
              value={r.rhrDelta === null ? '—' : `${formatSigned(r.rhrDelta, 1)} ${healthText.activity.bpm}`}
            />
            {gym ? <Stat label={t.perf} value={r.perfDeltaPct === null ? '—' : `${formatSigned(r.perfDeltaPct, 1)}%`} /> : null}
          </View>
        </>
      )}

      <SentinelSection sentinel={data.sentinel} />

      {smartDeload || deload?.suggest ? (
        <Callout label={t.deloadTitle} tone="danger">
          {smartDeload ? (
            <AppText>
              {t.smartDeloadReason(
                smartDeload.scores.map(String),
                smartDeload.sessionsPct.map((p) => `${formatSigned(p, 1)}%`),
              )}
            </AppText>
          ) : null}
          {deload?.suggest ? (
            <AppText>
              {t.deloadReason(
                formatNumber(Math.abs(deload.sleepDeltaMin)),
                formatNumber(deload.rhrDelta, 1),
                formatNumber(Math.abs(deload.perfDeltaPct), 1),
              )}
            </AppText>
          ) : null}
          <AppText variant="caption" color="textMuted">
            {t.deloadTips}
          </AppText>
        </Callout>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  flex: { flex: 1 },
});
