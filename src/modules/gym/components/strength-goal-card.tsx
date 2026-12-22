import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, daysBetween, monthOf, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDate, formatDecimal, formatShortDate, formatSigned, formatWeeks } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { LineChart } from '@/core/ui/charts/line-chart';
import { Icon } from '@/core/ui/icon';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { type ColorName, radius, spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { formatTopSet } from '../format';
import { GOAL_RULES, type GoalForecast, type GoalRoad, type StrengthKeep } from '../logic/strength-goal';
import { loadStrengthGoal } from '../strength-goal-overview';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.goal;
/** The goal itself, without a needless ".0". */
const round = (value: number) => formatDecimal(value, 0, 1);
const kg = (value: number) => `${formatDecimal(value, 1, 1)} ${gymText.kg}`;

/** What a filled dot, a hollow square and the line stand for: estimates and facts never look alike. */
const ESTIMATE: ColorName = 'training';
const ACTUAL: ColorName = 'energy';

const openGoal = () => router.push('/strength-goal');

/** Strength section, first: one lift on its way to the weight chosen for it; in a cut, how much of it is kept. */
export function StrengthGoalCard() {
  const { colors } = useTheme();
  const date = today();
  const { data: overview } = useDbQuery([GYM_SETS, GYM_WORKOUTS, SETTINGS_TABLE, 'programs'], (db) => loadStrengthGoal(db, date), date);
  if (!overview) return null;
  const road = overview.road;

  if (!road) {
    return (
      <Card title={t.ask} icon="weight-lifter">
        <AppText color="textMuted">{t.askBody}</AppText>
        <Button label={t.choose} icon="flag-outline" onPress={openGoal} />
      </Card>
    );
  }

  const { current, heaviest } = road;
  const edit = (
    <Pressable accessibilityRole="button" accessibilityLabel={t.change} hitSlop={12} onPress={openGoal}>
      <Icon name="pencil-outline" size={20} color={colors.textMuted} />
    </Pressable>
  );
  if (!current || !heaviest) {
    return (
      <Card title={t.title(round(road.goalKg))} icon="weight-lifter" right={edit}>
        <AppText color="textMuted">{t.empty(exerciseLabel(road.exercise))}</AppText>
      </Card>
    );
  }

  return (
    <Card title={t.title(round(road.goalKg))} icon="weight-lifter" note={t.method} right={edit}>
      <AppText color="textMuted">{exerciseLabel(road.exercise)}</AppText>
      <View style={styles.top}>
        <View style={styles.flex}>
          <View style={styles.markRow}>
            <Mark color={ESTIMATE} />
            <AppText variant="caption" color="textMuted">
              {t.estimated}
            </AppText>
          </View>
          <AppText variant="display">
            {formatDecimal(current.e1rm, 1, 1)}
            <AppText variant="heading" color="textMuted">
              {' '}
              {gymText.kg}
            </AppText>
          </AppText>
          <AppText variant="caption" color="textMuted">
            {t.from(formatTopSet(current.best.weightKg, current.best.reps), formatShortDate(current.best.date))}
          </AppText>
        </View>
        <View style={styles.flex}>
          <View style={styles.markRow}>
            <Mark color={ACTUAL} square />
            <AppText variant="caption" color="textMuted">
              {t.heaviest}
            </AppText>
          </View>
          <AppText variant="title">{formatTopSet(heaviest.weightKg, heaviest.reps)}</AppText>
          <AppText variant="caption" color="textMuted">
            {formatShortDate(heaviest.date)}
          </AppText>
        </View>
      </View>
      <View style={styles.stats}>
        <Stat label={t.left} value={road.leftKg ? kg(road.leftKg) : t.done} />
        <Stat
          label={t.changeOver(formatWeeks(road.change?.weeks ?? GOAL_RULES.changeWeeks))}
          value={road.change ? `${formatSigned(road.change.kg, 1)} ${gymText.kg}` : '—'}
        />
      </View>
      <RoadChart road={road} />
      {road.keep ? <Keep keep={road.keep} /> : road.forecast ? <Forecast forecast={road.forecast} goalKg={road.goalKg} /> : null}
    </Card>
  );
}

function Mark({ color, square = false }: { color: ColorName; square?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.mark, square ? { borderWidth: 2, borderColor: colors[color], borderRadius: 1 } : { backgroundColor: colors[color], borderRadius: 5 }]}
    />
  );
}

function RoadChart({ road }: { road: GoalRoad }) {
  const { colors } = useTheme();
  const first = road.weeks[0];
  if (!first || road.weeks.length < 2) return null;
  const x = (date: string) => daysBetween(first.weekStart, date);

  return (
    <View style={styles.chart}>
      <LineChart
        height={190}
        targets={[{ y: road.goalKg, color: colors.success, label: t.goalLine(round(road.goalKg)) }]}
        lines={
          road.trend
            ? [
                {
                  points: [road.trend.from, road.trend.to].map((p) => ({ x: x(p.date), y: p.kg })),
                  color: colors[ESTIMATE],
                  width: 2,
                },
              ]
            : []
        }
        dots={[
          { points: road.weeks.map((w) => ({ x: x(w.weekStart), y: w.heaviestKg })), color: colors[ACTUAL], shape: 'square' },
          { points: road.weeks.map((w) => ({ x: x(w.weekStart), y: w.e1rm })), color: colors[ESTIMATE] },
        ]}
        formatX={(value) => {
          const { day, month } = monthOf(addDays(first.weekStart, value));
          return `${day}/${month}`;
        }}
        formatY={(value) => formatDecimal(value, 0, 1)}
      />
      <View style={styles.legend}>
        <Legend label={t.legendEstimate} mark={<Mark color={ESTIMATE} />} />
        <Legend label={t.legendActual} mark={<Mark color={ACTUAL} square />} />
        {road.trend ? <Legend label={t.legendTrend} mark={<View style={[styles.line, { backgroundColor: colors[ESTIMATE] }]} />} /> : null}
      </View>
    </View>
  );
}

function Legend({ label, mark }: { label: string; mark: ReactNode }) {
  return (
    <View style={styles.markRow}>
      {mark}
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </View>
  );
}

function Forecast({ forecast, goalKg }: { forecast: GoalForecast; goalKg: number }) {
  const { colors } = useTheme();
  let main: string;
  let note: string | null = null;
  if (forecast.kind === 'range') {
    main = t.range(formatDate(forecast.from), formatDate(forecast.to));
    note = t.rangeNote(formatSigned(forecast.perWeek, 1));
  } else if (forecast.kind === 'reached') {
    main = forecast.lifted ? t.lifted(round(goalKg)) : t.reached(round(goalKg));
  } else {
    main = t.none;
    note = forecast.reason === 'fewWeeks' ? t.reasons.fewWeeks(forecast.weeks) : t.reasons[forecast.reason];
  }
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
      {forecast.kind === 'reached' ? null : (
        <AppText variant="caption" color="textMuted">
          {t.forecastTitle}
        </AppText>
      )}
      <AppText variant="heading">{main}</AppText>
      {note ? (
        <AppText variant="caption" color="textMuted">
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

function Keep({ keep }: { keep: StrengthKeep }) {
  const { colors } = useTheme();
  const { baselineKg, nowKg, keptPct } = keep;
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
      <AppText variant="caption" color="textMuted">
        {t.keepTitle}
      </AppText>
      {keptPct !== null && baselineKg !== null && nowKg !== null ? (
        <>
          <AppText variant="heading" color={keptPct >= 95 ? 'success' : keptPct >= 92 ? 'warning' : 'danger'}>
            {t.kept(formatDecimal(keptPct, 0, 0), keep.fromStart)}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {t.keepDetail(formatDecimal(nowKg, 1, 1), formatDecimal(baselineKg, 1, 1), formatShortDate(keep.cutStart), keep.fromStart)}
          </AppText>
        </>
      ) : (
        <AppText>{t.keepMissing[keep.missing ?? 'current']}</AppText>
      )}
      <AppText variant="caption" color="textMuted">
        {t.keepNote}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', gap: spacing.lg },
  stats: { flexDirection: 'row', gap: spacing.lg },
  markRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  mark: { width: 10, height: 10 },
  line: { width: 16, height: 2, borderRadius: 1 },
  chart: { gap: spacing.sm },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  box: { borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
});
