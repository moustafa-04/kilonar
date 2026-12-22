import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDecimal, formatInteger, formatShortDate, formatSigned, listText } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { DeltaChip } from '@/core/ui/delta-chip';
import { Fold } from '@/core/ui/fold';
import { Segmented } from '@/core/ui/segmented';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { formatE1rm, openExercise } from '../format';
import type { GymOverview } from '../gym-overview';
import type { ComparePeriod, SeriesChange } from '../logic/compare';
import { gymText } from '../strings';

const t = gymText.compare;
const PERIODS: readonly ComparePeriod[] = ['week', 'month', 'quarter', 'year'];
const TOP = 3;

const pct = (change: number) => `${formatSigned(change * 100, 1)}%`;

/** Ratio of two totals as a change; null when there is nothing to compare against. */
const changeOf = (current: number, previous: number) => (previous > 0 ? current / previous - 1 : null);

/** This week/month/quarter/year against the one before: strength, strength per kg, volume. */
export function CompareCard({ overview }: { overview: GymOverview }) {
  const [period, setPeriod] = useState<ComparePeriod>('month');
  const c = overview.comparisons[period];
  const gains = c.series.filter((s) => s.change > 0).slice(0, TOP);
  const losses = c.series
    .filter((s) => s.change < 0)
    .slice(-TOP)
    .reverse();
  const bodyWeight = c.bodyWeight
    ? ` ${t.bodyWeight(formatDecimal(c.bodyWeight.previous, 1, 1), formatDecimal(c.bodyWeight.current, 1, 1))}`
    : '';
  const note = c.strengthChange === null ? null : t.basis(c.series.length) + bodyWeight;

  return (
    <Card title={t.title} icon="compare-horizontal" note={note}>
      <Segmented options={PERIODS.map((p) => ({ value: p, label: t.periods[p] }))} value={period} onChange={setPeriod} />
      <AppText variant="caption" color="textMuted">
        {t.window[period]}
      </AppText>
      {c.previousPartial && c.firstDate ? (
        <AppText variant="caption" color="warning">
          {t.partial(formatShortDate(c.firstDate))}
        </AppText>
      ) : null}

      {c.strengthChange !== null ? (
          <View style={styles.hero}>
            <View style={styles.flex}>
              <AppText variant="caption" color="textMuted">
                {t.strength}
              </AppText>
              <AppText variant="title">
                {pct(c.strengthChange)}
              </AppText>
            </View>
            {c.relativeChange !== null ? (
              <View style={styles.flex}>
                <AppText variant="caption" color="textMuted">
                  {t.relative}
                </AppText>
                <AppText variant="title">
                  {pct(c.relativeChange)}
                </AppText>
              </View>
            ) : null}
          </View>
      ) : (
        <AppText color="textMuted">{t.noStrength}</AppText>
      )}

      <View style={styles.totals}>
        <Total label={t.days} current={c.current.trainingDays} previous={c.previous.trainingDays} />
        <Total label={t.sets} current={c.current.sets} previous={c.previous.sets} />
        <Total label={t.tonnage} current={c.current.tonnageKg} previous={c.previous.tonnageKg} unit={gymText.kg} />
      </View>

      {gains.length > 0 || losses.length > 0 ? (
        <Fold label={t.whatChanged}>
          {gains.length > 0 ? <ChangeList title={t.improved} items={gains} /> : null}
          {losses.length > 0 ? <ChangeList title={t.declined} items={losses} /> : null}
        </Fold>
      ) : null}
    </Card>
  );
}

function Total({ label, current, previous, unit }: { label: string; current: number; previous: number; unit?: string }) {
  const change = changeOf(current, previous);
  return (
    <View style={styles.total}>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      <AppText variant="heading">
        {formatInteger(current)}
        {unit ? ` ${unit}` : ''}
      </AppText>
      {change !== null ? <DeltaChip value={change} label={pct(change)} good={change === 0 ? null : change > 0} /> : null}
      <AppText variant="caption" color="textMuted">
        {t.previous(formatInteger(previous))}
      </AppText>
    </View>
  );
}

function ChangeList({ title, items }: { title: string; items: readonly SeriesChange[] }) {
  const { colors } = useTheme();
  return (
    <View style={styles.list}>
      <AppText variant="label" color="textMuted">
        {title}
      </AppText>
      {items.map((s) => (
        <Pressable
          key={`${s.exercise}|${s.variant}`}
          accessibilityRole="button"
          onPress={() => router.push(openExercise(s.exercise))}
          style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.surfaceMuted }]}>
          <View style={styles.flex}>
            <AppText numberOfLines={2}>{exerciseLabel(s.exercise)}</AppText>
            <AppText variant="caption" color="textMuted">
              {listText([s.variant, t.change(formatE1rm(s.previous), formatE1rm(s.current))])}
            </AppText>
          </View>
          <DeltaChip value={s.change} label={pct(s.change)} good={s.change > 0} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { flexDirection: 'row', gap: spacing.md },
  totals: { flexDirection: 'row', gap: spacing.md },
  total: { flex: 1, gap: 2 },
  list: { gap: spacing.xs },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
});
