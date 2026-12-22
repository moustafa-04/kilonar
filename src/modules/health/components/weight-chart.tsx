import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addDays, monthOf } from '@/core/dates';
import { formatDecimal } from '@/core/i18n/format';
import { LineChart } from '@/core/ui/charts/line-chart';
import { Segmented } from '@/core/ui/segmented';
import { AppText } from '@/core/ui/text';
import { type Colors, spacing, useTheme } from '@/core/ui/theme';

import { healthText } from '../strings';
import type { ProgramType } from '../types';
import { buildWeightChart, type ChartRange } from '../weight-chart-data';
import type { WeightOverview } from '../weight-overview';

const t = healthText.chart;

const phaseColor = (colors: Colors, type: ProgramType) =>
  type === 'bulk' ? colors.training : type === 'cut' ? colors.energy : colors.textMuted;

/** Every weigh-in, the trend through them, the program's target band and where the trend is heading. */
export function WeightChart({ overview }: { overview: WeightOverview }) {
  const { colors } = useTheme();
  const [range, setRange] = useState<ChartRange>('all');
  const chart = buildWeightChart(overview, range);
  if (!chart) return null;

  return (
    <View style={styles.box}>
      <LineChart
        height={220}
        // Stripes tell phases apart; one alone needs none.
        shades={chart.phases.length > 1 ? chart.phases.map((p) => ({ from: p.from, to: p.to, color: phaseColor(colors, p.type) })) : []}
        bands={chart.bands.map((b) => ({ points: b.points, color: phaseColor(colors, b.type) }))}
        lines={[
          { points: chart.trend, color: colors.weight, width: 3, area: true },
          { points: chart.projection, color: colors.weight, width: 2, dashed: true },
        ]}
        dots={{ points: chart.dots, color: colors.textMuted }}
        formatX={(x) => {
          const { day, month } = monthOf(addDays(chart.rangeStart, x));
          return `${day}/${month}`;
        }}
        formatY={(y) => formatDecimal(y, 0, 2)}
      />
      <View style={styles.legend}>
        <LegendItem color={colors.textMuted} shape="dot" label={t.daily} />
        <LegendItem color={colors.weight} shape="line" label={t.trend} />
        {chart.bands.length > 0 ? (
          <LegendItem color={phaseColor(colors, overview.program?.type ?? 'maintain')} shape="area" label={t.target} />
        ) : null}
        {chart.projection.length > 0 ? <LegendItem color={colors.weight} shape="dash" label={t.projection} /> : null}
      </View>
      <Segmented
        options={[
          { value: 'month', label: t.ranges.month },
          { value: 'quarter', label: t.ranges.quarter },
          { value: 'all', label: t.ranges.all },
        ]}
        value={range}
        onChange={setRange}
      />
    </View>
  );
}

function LegendItem({ color, shape, label }: { color: string; shape: 'dot' | 'line' | 'dash' | 'area'; label: string }) {
  const swatch =
    shape === 'dot'
      ? { width: 8, height: 8, borderRadius: 4, backgroundColor: color }
      : shape === 'line'
        ? { width: 16, height: 3, borderRadius: 2, backgroundColor: color }
        : shape === 'dash'
          ? { width: 16, height: 0, borderTopWidth: 2, borderStyle: 'dashed' as const, borderColor: color }
          : { width: 14, height: 10, borderRadius: 2, backgroundColor: color, opacity: 0.3 };
  return (
    <View style={styles.legendItem}>
      <View style={swatch} />
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
