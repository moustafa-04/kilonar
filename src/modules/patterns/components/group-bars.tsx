import { StyleSheet, View } from 'react-native';

import type { MetricDef } from '@/core/modules/types';
import { AppText } from '@/core/ui/text';
import { radius, spacing, useTheme } from '@/core/ui/theme';

import { formatAmount, formatValue } from '../render';

/**
 * Horizontal bars comparing a few groups. Values may be deviations from
 * the usual (then shown as "+20 د" / "−15 د" and the bars start at the
 * smallest), or plain values.
 */
export function GroupBars({
  bars,
  def,
  relative,
}: {
  bars: readonly { label: string; value: number }[];
  def: MetricDef;
  relative: boolean;
}) {
  const { colors } = useTheme();
  const values = bars.map((b) => b.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Plain positive values start from zero; deviations from the smallest group.
  const floor = relative || min < 0 ? min - (max - min) * 0.15 : 0;
  const span = max - floor || 1;
  const best = values.indexOf(max);

  return (
    <View style={styles.list}>
      {bars.map((b, i) => (
        <View key={`${b.label}${i}`} style={styles.row}>
          <AppText variant="caption" color="textMuted" style={styles.label} numberOfLines={2}>
            {b.label}
          </AppText>
          <View style={[styles.track, { backgroundColor: colors.track }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.max(4, ((b.value - floor) / span) * 100)}%`,
                  backgroundColor: i === best ? colors.primary : colors.textMuted,
                },
              ]}
            />
          </View>
          <AppText variant="caption" style={styles.value}>
            {relative ? `${b.value >= 0 ? '+' : '−'}${formatAmount(def, b.value)}` : formatValue(def, b.value)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { width: 96 },
  track: { flex: 1, height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  value: { width: 72, textAlign: 'end' },
});
