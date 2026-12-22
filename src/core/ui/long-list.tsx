import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { coreText } from '@/core/i18n/strings';
import { formatInteger } from '@/core/i18n/format';

import { Icon } from './icon';
import { AppText } from './text';
import { spacing, touchTarget, useTheme } from './theme';

/** The first `limit` items, and the rest after a tap. One item over the limit is simply shown. */
export function LongList<T>({ items, limit, children }: { items: readonly T[]; limit: number; children: (item: T, index: number) => ReactNode }) {
  const { colors } = useTheme();
  const [all, setAll] = useState(false);
  const long = items.length > limit + 1;
  const shown = long && !all ? items.slice(0, limit) : items;
  return (
    <View>
      {shown.map((item, i) => children(item, i))}
      {long ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: all }}
          onPress={() => setAll((a) => !a)}
          style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
          <AppText variant="label" color="primary">
            {all ? coreText.ui.showLess : coreText.ui.showAll(formatInteger(items.length))}
          </AppText>
          <Icon name={all ? 'chevron-up' : 'chevron-down'} size={20} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: touchTarget, marginBottom: -spacing.sm },
});
