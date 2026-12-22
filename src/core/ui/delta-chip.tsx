import { StyleSheet, View } from 'react-native';

import { Icon } from './icon';
import { AppText } from './text';
import { radius, spacing, useTheme } from './theme';

/**
 * A small change badge, e.g. "+0.3 كغ". `good` decides the color: during a
 * bulk a rise is good, during a cut a fall is; null keeps it neutral.
 */
export function DeltaChip({ value, label, good }: { value: number; label: string; good: boolean | null }) {
  const { colors } = useTheme();
  const color = good === null ? colors.textMuted : good ? colors.success : colors.warning;
  const icon = value > 0 ? 'arrow-top-right' : value < 0 ? 'arrow-bottom-right' : 'minus';

  return (
    <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
      <Icon name={icon} size={14} color={color} />
      <AppText variant="caption" style={{ color }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 2,
  },
});
