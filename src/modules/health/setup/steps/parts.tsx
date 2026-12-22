import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import type { SetupDraft } from '../draft';

/** What every question gets: the answers so far, a way to change them, and what's wrong after "Next". */
export interface StepProps<P extends string = never> {
  draft: SetupDraft;
  set: (patch: Partial<SetupDraft>) => void;
  problem: P | null;
}

export function StepTitle({ title, body }: { title: string; body?: string }) {
  return (
    <View style={styles.title}>
      <AppText variant="title">{title}</AppText>
      {body ? <AppText color="textMuted">{body}</AppText> : null}
    </View>
  );
}

/** What's wrong with an answer, under it. */
export function Problem({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <AppText variant="caption" color="danger">
      {text}
    </AppText>
  );
}

/** A second question on the same page. */
export function Part({ title, hint, children }: { title: string; hint?: string | null; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <AppText variant="cardTitle">{title}</AppText>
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
  title: { gap: 0 },
  part: { gap: spacing.sm },
});
