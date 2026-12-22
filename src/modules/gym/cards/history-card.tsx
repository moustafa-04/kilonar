import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDate, formatShortDate, listText } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Icon } from '@/core/ui/icon';
import { LongList } from '@/core/ui/long-list';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel, logKindOf } from '../catalog';
import { formatSets, variantLabel } from '../format';
import { setText, variantOf } from '../logic/strength';
import { deleteWorkout, listWorkouts, loadWorkout, type WorkoutSummary } from '../repo/workouts-repo';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.history;

/** Log section: every workout, the latest first; a tap shows what was done in it. Those logged here can be changed. */
export function HistoryCard() {
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS], listWorkouts);
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return null;
  return (
    <Card title={t.title} icon="history">
      {data.length === 0 ? <AppText color="textMuted">{t.empty}</AppText> : null}
      <LongList items={data} limit={5}>
        {(w) => (
          <WorkoutRow
            key={w.startTime}
            workout={w}
            open={open === w.startTime}
            onToggle={() => setOpen((o) => (o === w.startTime ? null : w.startTime))}
          />
        )}
      </LongList>
    </Card>
  );
}

function WorkoutRow({ workout: w, open, onToggle }: { workout: WorkoutSummary; open: boolean; onToggle: () => void }) {
  const { colors } = useTheme();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}>
        <View style={styles.flex}>
          <AppText numberOfLines={1}>{listText([formatShortDate(w.date), variantOf(w.title)])}</AppText>
          <AppText variant="caption" color="textMuted">
            {listText([t.detail(w.exercises, w.sets), w.source === 'hevy' && t.fromHevy])}
          </AppText>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.textMuted} />
      </Pressable>
      {open ? <WorkoutDetail workout={w} /> : null}
    </View>
  );
}

function WorkoutDetail({ workout: w }: { workout: WorkoutSummary }) {
  const db = useDb();
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS], (q) => loadWorkout(q, w.startTime), w.startTime);
  if (!data) return null;

  const remove = () =>
    Alert.alert(t.removeTitle, t.removeBody(variantLabel(variantOf(w.title)), formatDate(w.date)), [
      { text: t.cancel, style: 'cancel' },
      { text: t.remove, style: 'destructive', onPress: () => void deleteWorkout(db, w.startTime) },
    ]);

  return (
    <View style={styles.detail}>
      {data.exercises.map((e) => {
        const assisted = logKindOf(e.name) === 'assisted';
        const sets = e.sets.flatMap((s) => setText(assisted ? { ...s, weightKg: null, assistKg: s.weightKg } : s) ?? []);
        return (
          <View key={e.name}>
            <AppText variant="label">{exerciseLabel(e.name)}</AppText>
            {sets.length > 0 ? (
              <AppText variant="caption" color="textMuted">
                {formatSets(sets)}
              </AppText>
            ) : null}
          </View>
        );
      })}
      {w.source === 'app' ? (
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button
              label={t.edit}
              icon="pencil-outline"
              variant="secondary"
              onPress={() => router.push({ pathname: '/workout', params: { edit: w.startTime } })}
            />
          </View>
          <View style={styles.flex}>
            <Button label={t.remove} icon="trash-can-outline" variant="secondary" onPress={remove} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingVertical: spacing.xs },
  detail: { gap: spacing.sm, paddingBottom: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs },
});
