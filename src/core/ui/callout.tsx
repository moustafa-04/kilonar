import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from './text';
import { type ColorName, radius, spacing, useTheme } from './theme';

/** The one thing a card (or a page, with onPage) has to say, set apart from its numbers: a verdict in its color, then what it means. */
export function Callout({ label, tone = 'text', onPage = false, children }: { label?: string; tone?: ColorName; onPage?: boolean; children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: onPage ? colors.field : colors.surfaceMuted }]}>
      {label ? (
        <AppText variant="cardTitle" color={tone}>
          {label}
        </AppText>
      ) : null}
      {typeof children === 'string' ? <AppText>{children}</AppText> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, paddingHorizontal: spacing.md + 2, paddingVertical: spacing.md, gap: 2 },
});
