import { StyleSheet, View } from 'react-native';

import { type ColorName, radius, useTheme } from './theme';

/** A thin bar filled to `value / max`, capped at full. */
export function ProgressBar({ value, max, color = 'primary', height = 8 }: { value: number; max: number; color?: ColorName; height?: number }) {
  const { colors } = useTheme();
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;

  return (
    <View style={[styles.track, { height, backgroundColor: colors.track }]}>
      <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: colors[color] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
