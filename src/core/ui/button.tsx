import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from './icon';
import { AppText } from './text';
import { radius, spacing, touchTarget, useTheme } from './theme';

export function Button({
  label,
  onPress,
  icon,
  variant = 'primary',
  onPage = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary';
  /** Straight on the page, with no card around it. */
  onPage?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const primary = variant === 'primary';
  const foreground = primary ? colors.onPrimary : colors.primary;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: colors.primary }
          : { backgroundColor: onPage ? colors.field : colors.surfaceMuted },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.8 },
      ]}>
      {icon ? <Icon name={icon} size={20} color={foreground} /> : null}
      <AppText variant="label" style={{ color: foreground }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: touchTarget,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});
