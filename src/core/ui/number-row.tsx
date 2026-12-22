import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';

import { AppText } from './text';
import { fonts, radius, spacing, useTheme } from './theme';

/** One number asked for on its own line, big: the question, the number, its unit. The whole line opens the keyboard. */
export function NumberRow({
  label,
  hint,
  unit,
  value,
  onChange,
  error,
  maxLength = 6,
  autoFocus,
}: {
  label: string;
  hint?: string;
  unit?: string;
  value: string;
  onChange: (text: string) => void;
  /** What's wrong with it, under the line. */
  error?: string | null;
  maxLength?: number;
  autoFocus?: boolean;
}) {
  const { colors } = useTheme();
  const input = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.box}>
      <Pressable accessible={false} onPress={() => input.current?.focus()} style={styles.row}>
        <View style={styles.text}>
          <AppText>{label}</AppText>
          {hint ? (
            <AppText variant="caption" color="textMuted">
              {hint}
            </AppText>
          ) : null}
        </View>
        <TextInput
          ref={input}
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="decimal-pad"
          selectTextOnFocus
          autoFocus={autoFocus}
          maxLength={maxLength}
          placeholder="—"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={unit ? `${label} (${unit})` : label}
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.field, borderColor: error ? colors.danger : focused ? colors.primary : colors.field },
          ]}
        />
        <AppText color="textMuted" style={styles.unit}>
          {unit ?? ''}
        </AppText>
      </Pressable>
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64 },
  text: { flex: 1 },
  input: {
    width: 116,
    height: 58,
    borderRadius: radius.sm + 2,
    borderWidth: 2,
    paddingHorizontal: spacing.xs,
    paddingVertical: 0,
    fontFamily: fonts.display,
    fontSize: 27,
    textAlign: 'center',
  },
  unit: { width: 30 },
});
