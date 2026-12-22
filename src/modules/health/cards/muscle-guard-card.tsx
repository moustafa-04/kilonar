import { StyleSheet, View } from 'react-native';

import { addDays, daysBetween, monthOf, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatInteger, formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { LineChart } from '@/core/ui/charts/line-chart';
import { Fold } from '@/core/ui/fold';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing, useTheme } from '@/core/ui/theme';
import { ToggleChips } from '@/core/ui/toggle-chips';

import { MUSCLE_GUARD, type MuscleGuard, type StrengthChart, type StrengthLevel } from '../logic/muscle-guard';
import { loadStrength, type StrengthOverview } from '../muscle-guard-overview';
import { healthSettings } from '../settings';
import { healthText } from '../strings';
import { DAILY_LOG, PROGRAMS, UNRELIABLE_DAYS } from '../tables';

const t = healthText.muscleGuard;

const LEVEL_COLOR: Record<StrengthLevel, ColorName> = {
  noData: 'textMuted',
  holding: 'success',
  warn: 'warning',
  strong: 'danger',
};

const kg = (n: number) => formatDecimal(n, 1, 1);

/** Strength section: the tracked lifts through the phases. In a cut, are they holding; in a bulk, against the weight. */
export function MuscleGuardCard() {
  const date = today();
  // Settings change with every workout logged or imported, so new sessions show up too.
  const { data } = useDbQuery([PROGRAMS, DAILY_LOG, UNRELIABLE_DAYS, SETTINGS_TABLE], (db) => loadStrength(db, date), date);
  if (!data) return null;

  const title = data.phase === 'cut' ? t.titleCut : data.phase === 'bulk' ? t.titleBulk : t.title;
  const danger = data.guard?.level === 'strong';
  const note = [data.guard ? t.basis : null, data.chart ? t.chartBasis : null].filter((p) => p !== null).join('\n\n');
  return (
    <Card title={title} icon="arm-flex" accent={danger ? 'danger' : 'training'} note={note}>
      {data.guard ? <GuardView guard={data.guard} /> : null}
      {data.chart ? <ChartView chart={data.chart} /> : null}
      {data.phase === 'other' ? <LatestView latest={data.latest} /> : null}
      {data.guard ? <GuardDetails guard={data.guard} /> : null}
      <Fold label={t.pick}>
        <PickLifts available={data.available} tracked={data.tracked} picked={data.picked} />
      </Fold>
    </Card>
  );
}

function GuardView({ guard }: { guard: MuscleGuard }) {
  const level = t.level[guard.level];
  const [low, high] = MUSCLE_GUARD.raiseKcal;
  return (
    <Callout label={guard.pct === null ? level.label : `${level.label} (${formatSigned(guard.pct, 1)}%)`} tone={LEVEL_COLOR[guard.level]}>
      <AppText>{level.text}</AppText>
      {guard.level === 'strong' ? (
        <AppText variant="label" color="danger">
          {t.raise(formatInteger(low), formatInteger(high))}
        </AppText>
      ) : null}
    </Callout>
  );
}

function GuardDetails({ guard }: { guard: MuscleGuard }) {
  return (
    <Fold label={t.details}>
      {guard.lifts.map((l) => (
        <AppText key={l.series} variant="caption" color={l.pct !== null && -l.pct > MUSCLE_GUARD.warnPct ? 'danger' : 'text'}>
          {l.baselineKg !== null && l.nowKg !== null
            ? t.lift(l.label, kg(l.baselineKg), kg(l.nowKg), formatSigned(l.pct ?? 0, 1))
            : l.nowKg !== null
              ? t.liftNoBase(l.label, kg(l.nowKg))
              : t.liftNoCut(l.label, kg(l.baselineKg ?? 0))}
        </AppText>
      ))}
      {guard.skipped.length > 0 ? (
        <AppText variant="caption" color="textMuted">
          {t.skipped(formatInteger(guard.skipped.length))}
        </AppText>
      ) : null}
      <AppText variant="caption" color="textMuted">
        {t.since(formatShortDate(guard.cutStart), formatInteger(guard.daysIn))}
      </AppText>
    </Fold>
  );
}

/** Strength and weight, each as % from the window's start, on one axis. */
function ChartView({ chart }: { chart: StrengthChart }) {
  const { colors } = useTheme();
  const first = [chart.strength[0]?.date, chart.weight[0]?.date].filter((d) => d !== undefined).sort()[0];
  if (!first || chart.strength.length < 2) {
    return <AppText color="textMuted">{t.chartEmpty}</AppText>;
  }
  const strength = chart.strength.map((p) => ({ x: daysBetween(first, p.date), y: p.pct }));
  const weight = chart.weight.map((p) => ({ x: daysBetween(first, p.date), y: p.pct }));
  return (
    <>
      <LineChart
        height={180}
        lines={[
          { points: weight, color: colors.weight, width: 2 },
          { points: strength, color: colors.training },
        ]}
        dots={{ points: strength, color: colors.training }}
        formatX={(x) => {
          const { day, month } = monthOf(addDays(first, x));
          return `${day}/${month}`;
        }}
        formatY={(y) => `${formatSigned(y, 0)}%`}
      />
      <View style={styles.legend}>
        <LegendItem color={colors.training} label={t.strengthLine} />
        <LegendItem color={colors.weight} label={t.weightLine} />
      </View>
    </>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.line, { backgroundColor: color }]} />
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </View>
  );
}

function LatestView({ latest }: { latest: StrengthOverview['latest'] }) {
  if (latest.length === 0) return <AppText color="textMuted">{t.none}</AppText>;
  return (
    <View style={styles.list}>
      {latest.map((s) => (
        <AppText key={s.series} variant="caption">
          {t.last(s.label, kg(s.e1rmKg), formatShortDate(s.date))}
        </AppText>
      ))}
    </View>
  );
}

/** Which lifts to follow, each kind of workout apart. */
function PickLifts({ available, tracked, picked }: Pick<StrengthOverview, 'available' | 'tracked' | 'picked'>) {
  const db = useDb();
  const options = available.map((l) => ({ value: l.series, label: l.label }));
  const toggle = (series: string) => {
    const next = tracked.includes(series) ? tracked.filter((s) => s !== series) : [...tracked, series];
    void healthSettings.save(db, 'trackedLifts', next);
  };
  return (
    <>
      <AppText variant="caption" color="textMuted">
        {t.pickHint}
      </AppText>
      <ToggleChips options={options} selected={tracked} onToggle={toggle} />
      {picked ? <Button label={t.useMain} icon="restore" variant="secondary" onPress={() => void healthSettings.save(db, 'trackedLifts', null)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  legend: { flexDirection: 'row', gap: spacing.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  line: { width: 16, height: 3, borderRadius: 2 },
});
