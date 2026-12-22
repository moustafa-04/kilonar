import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './text';
import { radius, spacing, useTheme } from './theme';

/**
 * One optional question on one line: its label, then its answers. A second
 * tap on the chosen answer clears it, so "not answered" stays possible.
 */
export function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <AppText variant="label" color="textMuted" style={styles.label}>
        {label}
      </AppText>
      <View style={styles.options}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityLabel={`${label} ${o.label}`}
              accessibilityState={{ selected }}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => onChange(selected ? null : o.value)}
              style={({ pressed }) => [
                styles.option,
                { backgroundColor: selected ? colors.primary : colors.surfaceMuted },
                pressed && { opacity: 0.8 },
              ]}>
              <AppText variant="label" numberOfLines={1} style={{ color: selected ? colors.onPrimary : colors.text }}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { width: 92 },
  options: { flex: 1, flexDirection: 'row', gap: spacing.xs + 2 },
  option: { flex: 1, minHeight: 42, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
});
