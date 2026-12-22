import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDayBrief } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { Icon } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { openExercise } from '../format';
import { loadProgression } from '../progression-overview';
import { gymText } from '../strings';
import { suggestionText } from '../suggestion-text';
import { GYM_EXERCISES, GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.next;

/** Workout section: the next planned workout, with what to lift on each exercise (double progression). Hidden without one. */
export function NextWorkoutCard() {
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS, GYM_EXERCISES], (db) => loadProgression(db, date), date);
  const next = data?.next;
  if (!next) return null;

  const day = next.date === date ? t.today : next.date === addDays(date, 1) ? t.tomorrow : formatDayBrief(next.date);
  const steps = next.suggestions.map((s) => ({ ...suggestionText(s), exercise: s.exercise, up: s.step.kind !== 'repeat' }));
  return (
    <Card
      title={`${t.title}: ${next.title}`}
      icon="arrow-up-bold-circle-outline"
      note={t.note}
      right={
        <AppText variant="label" color="textMuted">
          {day}
        </AppText>
      }>
      <View>
        {steps.map((s, i) => (
          <Pressable
            key={s.exercise}
            accessibilityRole="button"
            onPress={() => router.push(openExercise(s.exercise))}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
              pressed && { backgroundColor: colors.surfaceMuted },
            ]}>
            <Icon name={s.up ? 'arrow-up-bold' : 'repeat'} size={18} color={s.up ? colors.success : colors.textMuted} />
            <View style={styles.flex}>
              <AppText numberOfLines={2}>{exerciseLabel(s.exercise)}</AppText>
              <AppText variant="caption" color={s.up ? 'success' : 'textMuted'}>
                {s.action}
              </AppText>
            </View>
            <AppText variant="cardTitle" style={styles.target}>
              {s.target}
            </AppText>
          </Pressable>
        ))}
      </View>
      <Button
        label={t.start}
        icon="play"
        variant="secondary"
        onPress={() => router.push({ pathname: '/workout', params: { from: next.from } })}
      />
      <Fold label={t.reasons}>
        {steps.map((s) => (
          <View key={s.exercise}>
            <AppText variant="label">{exerciseLabel(s.exercise)}</AppText>
            <AppText variant="caption" color="textMuted">
              {s.why}
            </AppText>
          </View>
        ))}
      </Fold>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.xs },
  target: { maxWidth: '42%', textAlign: 'end' },
});
