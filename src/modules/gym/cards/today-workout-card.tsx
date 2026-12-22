import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { Card } from '@/core/ui/card';
import { LongList } from '@/core/ui/long-list';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { formatSets, openExercise } from '../format';
import { loadDayWorkout } from '../gym-overview';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

/** Workout section: the day's training, once it's in the log. Hidden before. */
export function TodayWorkoutCard() {
  const { colors } = useTheme();
  const date = today();
  const { data: sessions } = useDbQuery([GYM_SETS, GYM_WORKOUTS], (db) => loadDayWorkout(db, date), date);
  if (!sessions || sessions.length === 0) return null;

  const name = sessions[0]?.variant;
  return (
    <Card title={name ? `${gymText.today.title}: ${name}` : gymText.today.title} icon="dumbbell">
      <LongList items={sessions} limit={4}>
        {(s) => (
          <Pressable
            key={`${s.exercise}|${s.variant}`}
            accessibilityRole="button"
            onPress={() => router.push(openExercise(s.exercise))}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}>
            <AppText>{exerciseLabel(s.exercise)}</AppText>
            <AppText variant="caption" color="textMuted">
              {formatSets(s.setsText)}
            </AppText>
          </Pressable>
        )}
      </LongList>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.xs + 2 },
});
