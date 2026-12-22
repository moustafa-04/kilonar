import { Pressable, StyleSheet, View } from 'react-native';

import type { ChipOption } from './chip-group';
import { AppText } from './text';
import { radius, spacing, useTheme } from './theme';

/** Any number of a few options, each switched on and off with a tap; looks like ChipGroup. */
export function ToggleChips<T extends string>({
  options,
  selected,
  onToggle,
}: {
  options: readonly ChipOption<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.group}>
      {options.map((option) => {
        const on = selected.includes(option.value);
        return (
          <Pressable
            key={option.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            hitSlop={4}
            onPress={() => onToggle(option.value)}
            style={[
              styles.chip,
              on
                ? { backgroundColor: colors.primary }
                : { backgroundColor: colors.surfaceMuted },
            ]}>
            <AppText variant="label" style={{ color: on ? colors.onPrimary : colors.text }}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    maxWidth: '100%',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm + 2,
  },
});
