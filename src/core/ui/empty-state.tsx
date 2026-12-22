import { StyleSheet, View } from 'react-native';

import { Icon, type IconName } from './icon';
import { AppText } from './text';
import { spacing, useTheme } from './theme';

export function EmptyState({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <Icon name={icon} size={56} color={colors.textMuted} />
      <AppText variant="heading" style={styles.center}>
        {title}
      </AppText>
      <AppText color="textMuted" style={styles.center}>
        {body}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
  center: { textAlign: 'center' },
});
