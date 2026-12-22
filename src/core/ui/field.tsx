import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from './text';
import { spacing } from './theme';

/** A question above its answers (chips, a segmented control…), with an optional line on what it is for. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      {children}
      {hint ? (
        <AppText variant="caption" color="textMuted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs + 2 },
});
