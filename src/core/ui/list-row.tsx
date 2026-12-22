import { Pressable, StyleSheet, View } from 'react-native';

import { forwardChevron, Icon, type IconName } from './icon';
import { AppText } from './text';
import { spacing, touchTarget, useTheme } from './theme';

/** A tappable settings-style row. Without `onPress` it is a plain info row. */
export function ListRow({
  title,
  subtitle,
  icon,
  value,
  onPress,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  value?: string;
  onPress?: () => void;
}) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}>
      {icon ? <Icon name={icon} size={22} color={colors.primary} /> : null}
      <View style={styles.text}>
        <AppText>{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" color="textMuted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ? <AppText color="textMuted">{value}</AppText> : null}
      {onPress ? <Icon name={forwardChevron} size={22} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1 },
});
