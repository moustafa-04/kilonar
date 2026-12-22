import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from './icon';
import { AppText } from './text';
import { radius, spacing, useTheme } from './theme';

export interface Option<T extends string> {
  value: T;
  icon: IconName;
  title: string;
  subtitle: string;
  /** Why it can't be picked; shown in place of the subtitle. */
  blocked?: string | null;
}

/** One of a few that each need a line of explaining: a row with its icon, and a mark on the chosen one. */
export function OptionList<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={styles.list}>
      {options.map((o) => {
        const selected = o.value === value;
        const blocked = Boolean(o.blocked);
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: blocked }}
            disabled={blocked}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: colors.surface, borderColor: selected ? colors.primary : colors.surface },
              pressed && { backgroundColor: colors.surfaceMuted },
            ]}>
            <Icon name={o.icon} size={26} color={blocked ? colors.surfaceRaised : selected ? colors.primary : colors.textMuted} />
            <View style={styles.text}>
              <AppText variant="cardTitle" color={blocked ? 'textMuted' : 'text'}>
                {o.title}
              </AppText>
              <AppText variant="caption" color={blocked ? 'warning' : 'textMuted'}>
                {o.blocked || o.subtitle}
              </AppText>
            </View>
            {blocked ? null : (
              <Icon
                name={selected ? 'check-circle' : 'circle-outline'}
                size={24}
                color={selected ? colors.primary : colors.surfaceRaised}
              />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md + 2,
    minHeight: 76,
    borderRadius: radius.md,
    borderWidth: 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  text: { flex: 1 },
});
