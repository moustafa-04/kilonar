import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './text';
import { radius, spacing, useTheme } from './theme';

export interface ChipOption<T> {
  value: T;
  label: string;
}

/** Single choice from a few options, shown as wrapping chips. */
export function ChipGroup<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.group} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            hitSlop={4}
            onPress={() => onChange(option.value)}
            style={[
              styles.chip,
              selected
                ? { backgroundColor: colors.primary }
                : { backgroundColor: colors.surfaceMuted },
            ]}>
            <AppText variant="label" style={{ color: selected ? colors.onPrimary : colors.text }}>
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
