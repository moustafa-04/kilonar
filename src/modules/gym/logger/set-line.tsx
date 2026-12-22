import { useRef } from 'react';
import { Pressable, StyleSheet, type TextInputInstance, View } from 'react-native';

import { Icon } from '@/core/ui/icon';
import { NumberInput } from '@/core/ui/number-input';
import { AppText } from '@/core/ui/text';
import { fonts, radius, spacing, touchTarget, useTheme } from '@/core/ui/theme';

import type { LogKind } from '../exercises';
import { type DraftSet, readSet } from '../logic/workout-draft';
import { gymText } from '../strings';

const t = gymText.logger;

/** What the two numbers of a set are, by the kind of exercise. */
export function columnsOf(kind: LogKind): { weight: string; count: string } {
  const c = t.columns;
  switch (kind) {
    case 'weight':
      return { weight: c.kg, count: c.reps };
    case 'reps':
      return { weight: c.added, count: c.reps };
    case 'time':
      return { weight: c.added, count: c.seconds };
    case 'assisted':
      return { weight: c.assist, count: c.reps };
  }
}

/** The heads over the numbers, once per exercise. */
export function SetHeads({ kind }: { kind: LogKind }) {
  const { weight, count } = columnsOf(kind);
  return (
    <View style={styles.line}>
      <View style={styles.number} />
      <AppText variant="caption" color="textMuted" numberOfLines={1} style={styles.head}>
        {weight}
      </AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={1} style={styles.head}>
        {count}
      </AppText>
      <View style={styles.tick} />
    </View>
  );
}

/** One set: its number (a tap makes it a warm-up), the weight, the repetitions, and a plate that fills once it's done. */
export function SetLine({
  set,
  number,
  kind,
  onChange,
  onTick,
}: {
  set: DraftSet;
  /** Its place among the working sets. */
  number: number;
  kind: LogKind;
  onChange: (set: DraftSet) => void;
  onTick: () => void;
}) {
  const { colors } = useTheme();
  const count = useRef<TextInputInstance>(null);
  const columns = columnsOf(kind);
  const wrong = set.done && readSet(set, kind) === null;
  const field = [
    styles.field,
    { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: wrong ? colors.danger : colors.surfaceMuted },
    set.done && !wrong && { backgroundColor: 'transparent', borderColor: colors.border },
  ];

  return (
    <View style={styles.line}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={set.warmup ? t.warmupSet : t.setNumber(number)}
        hitSlop={{ top: 4, bottom: 4, left: 6, right: 4 }}
        onPress={() => onChange({ ...set, warmup: !set.warmup })}
        style={({ pressed }) => [styles.number, pressed && { opacity: 0.6 }]}>
        {set.warmup ? <Icon name="fire" size={20} color={colors.warning} /> : <AppText variant="cardTitle" color="textMuted">{number}</AppText>}
      </Pressable>
      <NumberInput
        value={set.weight}
        onChangeText={(weight) => onChange({ ...set, weight })}
        submitBehavior="submit"
        returnKeyType="next"
        onSubmitEditing={() => count.current?.focus()}
        accessibilityLabel={`${columns.weight} ${number}`}
        boxStyle={styles.box}
        style={field}
      />
      <NumberInput
        ref={count}
        value={set.reps}
        onChangeText={(reps) => onChange({ ...set, reps })}
        keyboardType="number-pad"
        accessibilityLabel={`${columns.count} ${number}`}
        boxStyle={styles.box}
        style={field}
      />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={`${t.done} ${number}`}
        accessibilityState={{ checked: set.done }}
        onPress={onTick}
        style={styles.tick}>
        <View
          style={[
            styles.plate,
            set.done ? { backgroundColor: wrong ? colors.danger : colors.primary, borderColor: wrong ? colors.danger : colors.primary } : { borderColor: colors.steel },
          ]}>
          <Icon name="check" size={20} color={set.done ? colors.onPrimary : colors.steel} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  number: { width: 32, alignItems: 'center', justifyContent: 'center', minHeight: 40 },
  head: { flex: 1, textAlign: 'center' },
  box: { flex: 1, minWidth: 0 },
  field: {
    minHeight: touchTarget - 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    paddingVertical: 0,
    fontSize: 18,
    fontFamily: fonts.displaySemi,
    textAlign: 'center',
  },
  tick: { width: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  plate: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
