import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from './icon';
import { AppText } from './text';
import { spacing, touchTarget, useTheme } from './theme';

/** Details behind one line, opened with a tap: the page stays short until they're wanted. */
export function Fold({ label, children, open: startsOpen = false }: { label: string; children: ReactNode; open?: boolean }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(startsOpen);
  return (
    <View style={[styles.box, { borderTopColor: colors.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.line, pressed && { opacity: 0.7 }]}>
        <AppText variant="label" style={styles.label}>
          {label}
        </AppText>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.textMuted} />
      </Pressable>
      {open ? <View style={styles.content}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The line is a full touch target; the card's own padding already sits under it.
  box: { borderTopWidth: StyleSheet.hairlineWidth, marginBottom: -spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touchTarget },
  label: { flex: 1 },
  content: { gap: spacing.md, paddingBottom: spacing.sm },
});
