import { StyleSheet, View } from 'react-native';

import { AppText } from './text';
import { fonts, radius, spacing, useTheme } from './theme';

export type PillTone = 'success' | 'warning' | 'danger' | 'neutral';

/** A short status label, e.g. a verdict. */
export function Pill({ label, tone }: { label: string; tone: PillTone }) {
  const { colors } = useTheme();
  const color = tone === 'neutral' ? colors.textMuted : colors[tone];

  return (
    <View style={[styles.pill, { backgroundColor: colors.surfaceMuted }]}>
      <AppText variant="caption" style={[styles.text, { color }]}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 2,
  },
  text: { fontFamily: fonts.semibold },
});
