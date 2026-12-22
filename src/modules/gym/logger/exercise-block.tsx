import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatShortDate } from '@/core/i18n/format';
import { Icon, type IconName } from '@/core/ui/icon';
import { TextField } from '@/core/ui/text-field';
import { AppText } from '@/core/ui/text';
import { radius, spacing, touchTarget, useTheme } from '@/core/ui/theme';

import { exerciseLabel, logKindOf } from '../catalog';
import { formatSets, openExercise } from '../format';
import { setText } from '../logic/strength';
import { type DraftExercise, type DraftSet, nextSet } from '../logic/workout-draft';
import type { LastTime } from '../progression-overview';
import { gymText } from '../strings';
import { suggestionText } from '../suggestion-text';

import { SetHeads, SetLine } from './set-line';

const t = gymText.logger;

/** One exercise being logged: how it went last time, what to lift now, and its sets. */
export function ExerciseBlock({
  exercise: e,
  last,
  isFirst,
  isLast,
  onChange,
  onTick,
  onMove,
  onReplace,
  onRemove,
}: {
  exercise: DraftExercise;
  /** Undefined when it has never been done. */
  last: LastTime | undefined;
  isFirst: boolean;
  isLast: boolean;
  onChange: (exercise: DraftExercise) => void;
  onTick: (index: number) => void;
  onMove: (by: -1 | 1) => void;
  onReplace: () => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const kind = logKindOf(e.name);
  const setSets = (sets: DraftSet[]) => onChange({ ...e, sets });
  const suggestion = last?.suggestion ? suggestionText(last.suggestion) : null;
  const lastSets = last?.sets.flatMap((s) =>
    s.setType === 'warmup' ? [] : (setText(kind === 'assisted' ? { ...s, weightKg: null, assistKg: s.weightKg } : s) ?? []),
  );
  const numbers = workingNumbers(e.sets);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.header}>
        <AppText variant="cardTitle" style={styles.flex}>
          {exerciseLabel(e.name)}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.actions.more}
          accessibilityState={{ expanded: open }}
          hitSlop={6}
          onPress={() => setOpen((o) => !o)}
          style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]}>
          <Icon name={open ? 'chevron-up' : 'dots-vertical'} size={22} color={colors.textMuted} />
        </Pressable>
      </View>

      {open ? (
        <>
          <View style={styles.actions}>
            <Action icon="swap-horizontal" label={t.actions.replace} onPress={onReplace} />
            {isFirst ? null : <Action icon="arrow-up" label={t.actions.up} onPress={() => onMove(-1)} />}
            {isLast ? null : <Action icon="arrow-down" label={t.actions.down} onPress={() => onMove(1)} />}
            {last ? <Action icon="chart-line" label={t.actions.history} onPress={() => router.push(openExercise(e.name))} /> : null}
            <Action icon="trash-can-outline" label={t.actions.remove} onPress={onRemove} />
          </View>
          <TextField label={t.note} value={e.note} onChange={(note) => onChange({ ...e, note })} />
        </>
      ) : e.note.trim() !== '' ? (
        <AppText variant="caption">{e.note}</AppText>
      ) : null}

      <View>
        <AppText variant="caption" color="textMuted">
          {last && lastSets && lastSets.length > 0 ? t.last(formatShortDate(last.date), formatSets(lastSets)) : t.first}
        </AppText>
        {suggestion ? (
          <AppText variant="caption" color={last?.suggestion?.step.kind === 'repeat' ? 'text' : 'success'}>
            {t.suggested(suggestion.action, suggestion.target)}
          </AppText>
        ) : null}
      </View>

      <View style={styles.sets}>
        <SetHeads kind={kind} />
        {e.sets.map((set, i) => (
          <SetLine
            key={i}
            set={set}
            number={numbers[i] ?? i + 1}
            kind={kind}
            onChange={(changed) => setSets(e.sets.map((s, j) => (j === i ? changed : s)))}
            onTick={() => onTick(i)}
          />
        ))}
      </View>

      <View style={styles.actions}>
        <Action icon="plus" label={t.addSet} onPress={() => setSets([...e.sets, nextSet(e.sets)])} />
        {e.sets.length > 1 ? <Action icon="minus" label={t.removeSet} onPress={() => setSets(e.sets.slice(0, -1))} /> : null}
      </View>
    </View>
  );
}

/** Each set's place among the working sets; a warm-up carries the number of the one it comes before. */
function workingNumbers(sets: readonly DraftSet[]): number[] {
  let n = 0;
  return sets.map((s) => (s.warmup ? n + 1 : ++n));
}

function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={3}
      style={({ pressed }) => [styles.action, { backgroundColor: colors.surfaceMuted }, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={18} color={colors.primary} />
      <AppText variant="label">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  more: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginEnd: -spacing.sm },
  sets: { gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    minHeight: touchTarget - 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm + 2,
  },
});
