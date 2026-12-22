import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDecimal, listText } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { LongList } from '@/core/ui/long-list';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { formatE1rm, openExercise } from '../format';
import type { ExerciseLevel, GymOverview } from '../gym-overview';
import type { Level } from '../logic/standards';
import { gymText } from '../strings';

import { LevelBar } from './level-bar';

const t = gymText.levels;

export const levelName = (level: Level | null) => (level ? t.names[level] : t.belowBeginner);

/** e.g. "35 kg per hand, 0.46× your weight", or for dumbbells logged as both together "70 kg for the pair (35 per hand), …". */
export function levelDetail(l: ExerciseLevel): string {
  return listText([
    l.pairTotal
      ? t.pair(formatE1rm(l.e1rm), formatE1rm(l.comparableE1rm))
      : `${formatE1rm(l.e1rm)} ${gymText.kg}${l.standard.perHand ? ` ${t.perHand}` : ''}`,
    t.ratio(formatDecimal(l.comparableE1rm / l.bodyWeightKg, 2, 2)),
    l.standard.approximate && t.approximate,
  ]);
}

/** Every recent exercise that has a standard: its level for their body weight. The free weights first; the machines, only roughly comparable, behind a tap. */
export function LevelsCard({ overview }: { overview: GymOverview }) {
  const bodyWeight = overview.bodyWeightKg;
  const free = overview.levels.filter((l) => !l.standard.approximate);
  const machines = overview.levels.filter((l) => l.standard.approximate);
  const note = bodyWeight !== null && overview.levels.length > 0 ? t.hint(formatDecimal(bodyWeight, 1, 1)) : null;
  return (
    <Card title={t.title} icon="podium" note={note}>
      {bodyWeight === null ? <AppText color="textMuted">{t.noWeight}</AppText> : null}
      {bodyWeight !== null && overview.levels.length === 0 ? <AppText color="textMuted">{t.none}</AppText> : null}
      <LevelList levels={free} />
      {machines.length > 0 ? (
        <Fold label={t.machines} open={free.length === 0}>
          <AppText variant="caption" color="textMuted">
            {t.machinesNote}
          </AppText>
          <LevelList levels={machines} />
        </Fold>
      ) : null}
    </Card>
  );
}

function LevelList({ levels }: { levels: readonly ExerciseLevel[] }) {
  const { colors } = useTheme();
  if (levels.length === 0) return null;
  return (
    <LongList items={levels} limit={4}>
      {(l) => (
        <Pressable
          key={l.exercise}
          accessibilityRole="button"
          onPress={() => router.push(openExercise(l.exercise))}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}>
          <View style={styles.header}>
            <AppText style={styles.flex} numberOfLines={2}>
              {exerciseLabel(l.exercise)}
            </AppText>
            <AppText variant="label" color={l.result.level ? 'primary' : 'textMuted'}>
              {levelName(l.result.level)}
            </AppText>
          </View>
          <LevelBar score={l.result.score} />
          <AppText variant="caption" color="textMuted">
            {levelDetail(l)}
          </AppText>
        </Pressable>
      )}
    </LongList>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { gap: spacing.xs, paddingVertical: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
