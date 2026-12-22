import { StyleSheet, TextInput, View } from 'react-native';

import { AppText } from './text';
import { fonts, radius, spacing, touchTarget, useTheme } from './theme';

/** A labelled numeric input. Parse the text with parseDecimal. */
export function NumberField({
  label,
  value,
  onChange,
  unit,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  unit?: string;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.field}>
      <AppText variant="caption" color="textMuted">
        {label}
        {unit ? ` (${unit})` : ''}
      </AppText>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        selectTextOnFocus
        accessibilityLabel={label}
        style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, gap: spacing.xs },
  input: {
    minHeight: touchTarget,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    fontSize: 18,
    fontFamily: fonts.displaySemi,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
});
