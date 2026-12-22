import { StyleSheet, TextInput, View } from 'react-native';

import { AppText } from './text';
import { fonts, radius, spacing, touchTarget, useTheme } from './theme';

export function TextField({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) {
  const { colors } = useTheme();

  return (
    <View style={styles.field}>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      <TextInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  input: {
    minHeight: touchTarget,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
});
