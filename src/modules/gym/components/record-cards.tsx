import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, today } from '@/core/dates';
import { formatShortDate, listText } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { forwardChevron, Icon } from '@/core/ui/icon';
import { LongList } from '@/core/ui/long-list';
import { Pill } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { formatTopSet, openExercise, STATUS_TONES } from '../format';
import type { GymOverview } from '../gym-overview';
import { gymText } from '../strings';

/** Exercises not trained for this many days are greyed out. */
const STALE_DAYS = 60;

/** An exercise on a line; the tap opens its page. */
function ExerciseRow({ exercise, detail, muted = false, right }: { exercise: string; detail: string; muted?: boolean; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(openExercise(exercise))}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}>
      <View style={styles.flex}>
        <AppText numberOfLines={2} color={muted ? 'textMuted' : 'text'}>
          {exerciseLabel(exercise)}
        </AppText>
        <AppText variant="caption" color="textMuted">
          {detail}
        </AppText>
      </View>
      {right}
      <Icon name={forwardChevron} size={20} color={colors.textMuted} />
    </Pressable>
  );
}

/** Records section, first: every personal record of the last 30 days. */
export function PrsCard({ overview }: { overview: GymOverview }) {
  const t = gymText.prs;
  return (
    <Card title={t.title} icon="trophy-outline" accent="warning">
      {overview.recentPrs.length === 0 ? <AppText color="textMuted">{t.none}</AppText> : null}
      <LongList items={overview.recentPrs} limit={5}>
        {(s) =>
          s.best ? (
            <ExerciseRow
              key={`${s.exercise}|${s.variant}`}
              exercise={s.exercise}
              detail={listText([formatShortDate(s.best.date), s.variant])}
              right={<AppText variant="cardTitle">{formatTopSet(s.best.weightKg, s.best.reps)}</AppText>}
            />
          ) : null
        }
      </LongList>
    </Card>
  );
}

/** Records section: every exercise ever logged, the last trained first. */
export function ExercisesCard({ overview }: { overview: GymOverview }) {
  const t = gymText.exercises;
  const cutoff = addDays(today(), -STALE_DAYS);
  return (
    <Card title={t.title} icon="format-list-bulleted">
      <LongList items={overview.exercises} limit={6}>
        {(e) => {
          const current = e.series[0];
          const stale = e.lastDate < cutoff;
          return (
            <ExerciseRow
              key={e.exercise}
              exercise={e.exercise}
              muted={stale}
              detail={listText([gymText.muscles[e.muscle], t.lastDone(formatShortDate(e.lastDate))])}
              right={
                current && !stale ? <Pill label={gymText.status[current.check.status]} tone={STATUS_TONES[current.check.status]} /> : null
              }
            />
          );
        }}
      </LongList>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.xs },
});
