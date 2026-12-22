import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from './icon';
import { AppText } from './text';
import { radius, spacing, useTheme } from './theme';

/** A few short answers side by side, all in sight, each a big target. Nothing is chosen while `value` is null. */
export function Tiles<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string; icon?: IconName }[];
  value: T | null;
  onChange: (value: T) => void;
  /** The question, for screen readers. */
  label?: string;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.row}>
      {options.map((o) => {
        const selected = o.value === value;
        const ink = selected ? colors.onPrimary : colors.text;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              styles.tile,
              { backgroundColor: selected ? colors.primary : colors.surface },
              pressed && { opacity: 0.8 },
            ]}>
            {o.icon ? <Icon name={o.icon} size={22} color={selected ? colors.onPrimary : colors.textMuted} /> : null}
            <AppText variant="cardTitle" numberOfLines={1} adjustsFontSizeToFit style={{ color: ink }}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm - 2 },
  tile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 54,
    borderRadius: radius.sm + 2,
    paddingHorizontal: spacing.xs,
  },
});
