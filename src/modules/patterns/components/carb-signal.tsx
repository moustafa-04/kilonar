import { StyleSheet, View } from 'react-native';

import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { carbSentence } from '../carb-text';
import { type CarbResult, carbConfidence } from '../logic/carb-performance';
import { patternText } from '../strings';

const t = patternText.carbs;

/** Carbs (day before or same day) vs training performance, as one sentence. */
export function CarbSignal({ result, divided = true }: { result: CarbResult; divided?: boolean }) {
  const { colors } = useTheme();
  if (!result.ok) {
    return (
      <View style={[styles.box, divided && styles.divided, { borderTopColor: colors.border }]}>
        <AppText variant="label" color="textMuted">
          {t.title}
        </AppText>
        <AppText variant="caption" color="textMuted">
          {t.notEnough(result.sessions)}
        </AppText>
      </View>
    );
  }

  const s = result.signal;
  const confidence = carbConfidence(s.p);

  return (
    <View style={[styles.box, divided && styles.divided, { borderTopColor: colors.border }]}>
      <AppText variant="label" color={confidence === 'clear' ? 'primary' : 'textMuted'}>
        {t.title}
      </AppText>
      <AppText>{carbSentence(s)}</AppText>
      <AppText variant="caption" color="textMuted">
        {t.basis(s.sessions, t.confidence[confidence])}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
});
