import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { coreText } from '@/core/i18n/strings';

import { Icon, type IconName } from './icon';
import { AppText } from './text';
import { type ColorName, radius, spacing, useTheme } from './theme';

/**
 * A panel. `accent` colors the title's icon. `note` is the fine print (how a
 * number is worked out, where it comes from): it stays behind the ⓘ in the
 * title until asked for. `lead` puts the content straight on the floor, no
 * panel: for the one number a section opens with.
 */
export function Card({
  title,
  icon,
  accent = 'primary',
  right,
  note,
  lead = false,
  children,
}: {
  title?: string;
  icon?: IconName;
  accent?: ColorName;
  right?: ReactNode;
  note?: string | null;
  lead?: boolean;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const [noteOpen, setNoteOpen] = useState(false);

  return (
    <View style={lead ? styles.lead : [styles.card, { backgroundColor: colors.surface }]}>
      {title ? (
        <View style={styles.header}>
          {icon ? <Icon name={icon} size={20} color={colors[accent]} /> : null}
          <AppText variant="cardTitle" style={styles.title}>
            {title}
          </AppText>
          {right}
          {note ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={coreText.ui.explain}
              accessibilityState={{ expanded: noteOpen }}
              hitSlop={12}
              onPress={() => setNoteOpen((open) => !open)}>
              <Icon name={noteOpen ? 'information' : 'information-outline'} size={20} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {note && noteOpen ? (
        <View style={[styles.note, { backgroundColor: colors.surfaceMuted }]}>
          <AppText variant="caption" color="textMuted">
            {note}
          </AppText>
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  lead: { paddingHorizontal: spacing.xs, paddingTop: spacing.xs, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 28 },
  title: { flex: 1 },
  note: { borderRadius: radius.sm, padding: spacing.md },
});
