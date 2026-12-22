import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';

import { addDays, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatDays, formatNumber, formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { Pill } from '@/core/ui/pill';
import { ProgressBar } from '@/core/ui/progress-bar';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing } from '@/core/ui/theme';

import { type CreatineOverview, loadCreatineOverview, type RunningTrial, startCreatineTrial } from '../creatine-overview';
import { SATURATED_PCT, type VerdictKind, WAIST_STABLE_CM } from '../logic/creatine';
import type { PctChange, PerformanceComparison } from '../logic/creatine-performance';
import { endCreatineTrial, setCreatineDose } from '../repo/creatine-repo';
import { healthText } from '../strings';
import { CREATINE_DOSES, CREATINE_TRIALS, DAILY_LOG, MEASUREMENTS } from '../tables';

const t = healthText.creatine;
const kg = (value: number) => `${formatSigned(value, 1)} ${healthText.kg}`;

const VERDICT_COLOR: Record<VerdictKind, ColorName> = {
  responder: 'success',
  partial: 'warning',
  nonResponder: 'danger',
  lowAdherence: 'textMuted',
};

/** Today: the card while a trial is relevant; afterwards it lives under Settings. */
export function CreatineTodayCard() {
  const date = today();
  const { data } = useCreatine(date);
  return data?.onToday ? <CreatineTrialCard data={data} /> : null;
}

/** The Settings screen: always there, so another trial can start. */
export function CreatineCard() {
  const { data } = useCreatine(today());
  return data ? <CreatineTrialCard data={data} /> : null;
}

function useCreatine(date: string) {
  // Settings change on every import, so new sessions show up too.
  return useDbQuery(
    [CREATINE_TRIALS, CREATINE_DOSES, DAILY_LOG, MEASUREMENTS, SETTINGS_TABLE],
    (db) => loadCreatineOverview(db, date),
    date,
  );
}

function CreatineTrialCard({ data }: { data: CreatineOverview }) {
  const db = useDb();
  const start = () => startCreatineTrial(db, data.date);
  const latest = data.latest;

  if (!latest) {
    return (
      <Card title={t.title} icon="flask-outline" accent="energy">
        <AppText color="textMuted">{t.intro}</AppText>
        <AppText variant="caption" color="textMuted">
          {t.needsWaist}
        </AppText>
        <Button label={t.start} icon="play" onPress={() => void start()} />
      </Card>
    );
  }

  if (latest.trial.endDate !== null) {
    return (
      <Card title={t.title} icon="flask-outline" accent="energy">
        <AppText color="textMuted">{t.ended(formatShortDate(latest.trial.endDate))}</AppText>
        {latest.verdict.state === 'waiting' ? <AppText color="textMuted">{t.endedEarly}</AppText> : <VerdictBox latest={latest} />}
        {latest.performance?.enough ? <PerformanceNumbers performance={latest.performance} /> : null}
        <Button label={t.startAgain} icon="restart" variant="secondary" onPress={() => void start()} />
      </Card>
    );
  }

  return <RunningCard data={data} latest={latest} />;
}

function RunningCard({ data, latest }: { data: CreatineOverview; latest: RunningTrial }) {
  const db = useDb();
  const { saturation, trial, split, waist } = latest;
  const yesterday = addDays(data.date, -1);

  const confirmEnd = () => {
    Alert.alert(t.endTitle, t.endBody, [
      { text: t.cancel, style: 'cancel' },
      { text: t.end, style: 'destructive', onPress: () => void endCreatineTrial(db, trial, data.date) },
    ]);
  };

  return (
    <Card
      title={t.title}
      icon="flask-outline"
      accent="energy"
      note={t.basis(formatNumber(saturation.adherencePct))}
      right={<Pill label={t.day(saturation.dayNumber)} tone="neutral" />}>
      <View style={styles.spread}>
        <AppText variant="label">{t.saturation}</AppText>
        <AppText variant="heading">{`${formatNumber(saturation.pct)}%`}</AppText>
      </View>
      <ProgressBar value={saturation.pct} max={100} color={saturation.pct >= SATURATED_PCT ? 'success' : 'energy'} />
      <Button
        label={saturation.takenToday ? t.taken : t.ask}
        icon={saturation.takenToday ? 'check' : 'flask-plus-outline'}
        variant={saturation.takenToday ? 'secondary' : 'primary'}
        onPress={() => void setCreatineDose(db, data.date, !saturation.takenToday)}
      />
      {saturation.missedYesterday ? (
        <View style={styles.alert}>
          <AppText color="warning">{t.missed}</AppText>
          <Button label={t.tookYesterday} variant="secondary" onPress={() => void setCreatineDose(db, yesterday, true)} />
        </View>
      ) : null}

      <VerdictBox latest={latest} />
      {latest.waistDue ? (
        <Button
          label={waist.state === 'noBaseline' ? t.measureBaseline : t.measureAgain}
          icon="tape-measure"
          variant="secondary"
          onPress={() => router.push('/measurement')}
        />
      ) : null}

      <Fold label={t.details}>
      {split ? (
        <View style={styles.row}>
          <Stat label={t.water} value={kg(split.waterKg)} detail={t.waterMargin} />
          <Stat label={t.tissue} value={kg(split.tissueKg)} />
          <Stat
            label={t.waist}
            value={waist.changeCm === null ? '—' : `${formatSigned(waist.changeCm, 1)} ${healthText.measurements.cm}`}
            detail={waist.latestCm === null ? undefined : `${formatDecimal(waist.latestCm, 0, 1)} ${healthText.measurements.cm}`}
          />
        </View>
      ) : (
        <AppText color="textMuted">{t.noSplit}</AppText>
      )}
      <AppText variant="caption" color="textMuted">
        {waterSentence(latest)}
      </AppText>
      <PerformanceBlock latest={latest} />
      <AppText variant="caption" color="textMuted">
        {t.hydration}
      </AppText>
      <Button label={t.end} variant="secondary" onPress={confirmEnd} />
      </Fold>
    </Card>
  );
}

function waterSentence({ waist, waterKg, trial }: RunningTrial): string {
  const parts: string[] = [];
  if (waist.state === 'grew') parts.push(t.waterGrew(formatDecimal(waist.changeCm ?? 0, 1, 1), formatDecimal(WAIST_STABLE_CM, 1, 1)));
  else if (waterKg <= 0) parts.push(t.waterNone);
  else if (waist.state === 'stable') parts.push(t.waterConfirmed(formatDecimal(waterKg, 1, 1)));
  else parts.push(t.waterUnconfirmed(formatDecimal(waterKg, 1, 1)));
  if (trial.baselineTdee === null) parts.push(t.noBaselineTdee);
  else if (trial.baselineSource !== 'calibrated' && trial.baselineSource !== 'scale') parts.push(t.roughBaseline);
  return parts.join(' ');
}

const changeDetail = (prior: PctChange | null) => (prior ? t.priorPct(formatSigned(prior.pct, 1)) : t.noPrior);

function PerformanceBlock({ latest }: { latest: RunningTrial }) {
  const { performance, saturation } = latest;
  if (saturation.saturatedOn === null || !performance) {
    return (
      <AppText variant="caption" color="textMuted">
        {t.performanceLater}
      </AppText>
    );
  }
  if (!performance.enough) {
    return (
      <AppText variant="caption" color="textMuted">
        {t.performanceMissing}
      </AppText>
    );
  }
  return <PerformanceNumbers performance={performance} />;
}

function PerformanceNumbers({ performance: p }: { performance: PerformanceComparison }) {
  return (
    <>
      <AppText variant="label">{t.performance}</AppText>
      <View style={styles.row}>
        {p.reps ? (
          <Stat
            label={t.reps}
            value={formatSigned(p.reps.gain, 1)}
            detail={t.repsDetail(formatNumber(p.reps.before, 1), formatNumber(p.reps.after, 1))}
          />
        ) : null}
        {p.e1rm ? <Stat label={t.e1rm} value={`${formatSigned(p.e1rm.pct, 1)}%`} detail={changeDetail(p.priorE1rm)} /> : null}
        {p.volume ? <Stat label={t.volume} value={`${formatSigned(p.volume.pct, 1)}%`} detail={changeDetail(p.priorVolume)} /> : null}
      </View>
      {p.lastSession ? (
        <AppText variant="caption" color="textMuted">
          {t.lastSession(formatShortDate(p.lastSession))}
        </AppText>
      ) : null}
    </>
  );
}

function VerdictBox({ latest }: { latest: RunningTrial }) {
  const { verdict, water, saturation } = latest;

  if (verdict.state === 'waiting') {
    return (
      <AppText variant="caption" color="textMuted">
        {t.waiting(formatDays(verdict.daysLeft))}
      </AppText>
    );
  }
  if (verdict.state === 'missing') {
    return (
      <Callout label={t.verdictTitle}>
        {verdict.missing.map((m) => (
          <AppText key={m} color="textMuted">
            {t.missing[m]}
          </AppText>
        ))}
      </Callout>
    );
  }

  const color = VERDICT_COLOR[verdict.kind];
  return (
    <Callout label={t.verdict[verdict.kind].label} tone={color}>
      <AppText>
        {verdict.kind === 'lowAdherence' ? t.lowAdherenceText(formatNumber(saturation.adherencePct)) : t.verdict[verdict.kind].text}
      </AppText>
      {water ? (
        <AppText variant="caption" color="textMuted">
          {water.waistGrew ? t.waterBasisGrew(kg(water.excessKg)) : t.waterBasis(kg(water.excessKg))}
        </AppText>
      ) : null}
      {verdict.final ? null : (
        <AppText variant="caption" color="textMuted">
          {t.provisional}
        </AppText>
      )}
    </Callout>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  alert: { gap: spacing.sm },
});
