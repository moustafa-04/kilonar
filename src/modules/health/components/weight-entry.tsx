import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { IsoDate } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { parseDecimal } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Icon, type IconName } from '@/core/ui/icon';
import { NumberInput } from '@/core/ui/number-input';
import { AppText } from '@/core/ui/text';
import { fonts, radius, spacing, touchTarget, useTheme } from '@/core/ui/theme';

import { formatKg } from '../format';
import { isValidWeight, saveWeight, WEIGHT_MAX_KG, WEIGHT_MIN_KG } from '../repo/daily-log-repo';
import { healthText } from '../strings';

const STEP_KG = 0.1;

/**
 * Weight input that starts from `initialKg` (yesterday's weight), so a
 * normal morning is one tap on "save". Remount with a new `key` to reset it.
 */
export function WeightEntry({
  date,
  initialKg,
  onDone,
  onCancel,
}: {
  date: IsoDate;
  initialKg: number | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const db = useDb();
  const { colors } = useTheme();
  const [text, setText] = useState(initialKg === null ? '' : formatKg(initialKg));
  const [error, setError] = useState<string | null>(null);
  const t = healthText.weight;
  const value = parseDecimal(text);

  const step = (delta: number) => {
    const base = value ?? initialKg;
    if (base === null) return;
    setText(formatKg(Math.round((base + delta) * 100) / 100));
    setError(null);
  };

  const save = async () => {
    if (value === null || !isValidWeight(value)) {
      setError(t.invalid(WEIGHT_MIN_KG, WEIGHT_MAX_KG));
      return;
    }
    await saveWeight(db, date, value);
    onDone();
  };

  return (
    <View style={styles.container}>
      <AppText variant="caption" color="textMuted">
        {t.morning}
      </AppText>
      <View style={styles.stepper}>
        <StepButton icon="minus" label={t.decrease} onPress={() => step(-STEP_KG)} />
        <NumberInput
          value={text}
          onChangeText={(next) => {
            setText(next);
            setError(null);
          }}
          placeholder="75.0"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={t.morning}
          boxStyle={styles.box}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        />
        <StepButton icon="plus" label={t.increase} onPress={() => step(STEP_KG)} />
      </View>
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button label={t.save} icon="check" onPress={() => void save()} />
        </View>
        {onCancel ? (
          <View style={styles.action}>
            <Button label={t.cancel} variant="secondary" onPress={onCancel} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function StepButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stepButton,
        { backgroundColor: colors.surfaceMuted },
        pressed && { opacity: 0.7 },
      ]}>
      <Icon name={icon} size={26} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  box: { flex: 1, minWidth: 0 },
  input: {
    minHeight: 64,
    borderRadius: radius.md,
    fontSize: 36,
    fontFamily: fonts.bold,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  stepButton: {
    width: touchTarget + 8,
    height: touchTarget + 8,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
});
