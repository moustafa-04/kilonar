import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { coreText } from '@/core/i18n/strings';

import { backChevron, Icon } from './icon';
import { AppText } from './text';
import { spacing, touchTarget, useTheme } from './theme';

/** The top of a screen that draws its own: back (or close) at the start, the title, and room for one thing at the end. */
export function ScreenHeader({ title, onBack, close = false, right }: { title: string; onBack: () => void; close?: boolean; right?: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.xs }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={close ? coreText.log.close : coreText.log.back}
        onPress={onBack}
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}>
        <Icon name={close ? 'close' : backChevron} size={26} color={colors.text} />
      </Pressable>
      <AppText variant="heading" numberOfLines={1} style={styles.title}>
        {title}
      </AppText>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  button: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
});
