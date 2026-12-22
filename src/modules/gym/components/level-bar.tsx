import { StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/core/ui/theme';

import { LEVELS } from '../logic/standards';

/** Five segments, one per level, filled up to `score` (0 = start of beginner … 4 = elite). */
export function LevelBar({ score }: { score: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      {LEVELS.map((level, i) => {
        // Each segment covers [i, i + 1) of the score; elite counts as full once reached.
        const fill = i === LEVELS.length - 1 ? (score >= i ? 1 : 0) : Math.min(1, Math.max(0, score - i));
        return (
          <View key={level} style={[styles.segment, { backgroundColor: colors.track }]}>
            <View style={[styles.fill, { width: `${fill * 100}%`, backgroundColor: colors.primary }]} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: spacing.xs },
  segment: { flex: 1, height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
