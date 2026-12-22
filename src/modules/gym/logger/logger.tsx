import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, KeyboardAvoidingView, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { Button } from '@/core/ui/button';
import { DateStepper } from '@/core/ui/date-stepper';
import { ScreenHeader } from '@/core/ui/screen-header';
import { AppText } from '@/core/ui/text';
import { TextField } from '@/core/ui/text-field';
import { radius, spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel, logKindOf } from '../catalog';
import { type DraftExercise, endOf, moveToDay, newExercise, progressOf, setsToStore, type WorkoutDraft } from '../logic/workout-draft';
import { loadLastTimes } from '../progression-overview';
import { saveDraft, saveWorkout } from '../repo/workouts-repo';
import { gymText } from '../strings';
import { GYM_EXERCISES, GYM_SETS, GYM_WORKOUTS } from '../tables';

import { setsFor } from './build-draft';
import { ExerciseBlock } from './exercise-block';
import { ExercisePicker } from './exercise-picker';
import { RestClock } from './rest-clock';

const t = gymText.logger;

/** The open workout is written down this long after the last change. */
const SAVE_MS = 400;

/** Keeps the open workout in the database, so closing the app loses nothing. Returns what ends it. */
function useKeptDraft(draft: WorkoutDraft, keep: boolean): () => Promise<void> {
  const db = useDb();
  const unsaved = useRef<WorkoutDraft | null>(null);
  const over = useRef(false);

  useEffect(() => {
    if (!keep) return;
    unsaved.current = draft;
    const timer = setTimeout(() => {
      if (over.current) return;
      unsaved.current = null;
      void saveDraft(db, draft);
    }, SAVE_MS);
    return () => clearTimeout(timer);
  }, [db, draft, keep]);

  useEffect(() => {
    const flush = () => {
      if (over.current || unsaved.current === null) return;
      void saveDraft(db, unsaved.current);
      unsaved.current = null;
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, [db]);

  return async () => {
    over.current = true;
    if (keep) await saveDraft(db, null);
  };
}

/** The workout itself. A new one is kept until it's saved or thrown away; changes to a stored one only when they're saved. */
export function Logger({ initial, onDone }: { initial: WorkoutDraft; onDone: () => void }) {
  const db = useDb();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const editing = initial.editing !== null;
  const [draft, setDraft] = useState(initial);
  const [picking, setPicking] = useState<{ replace: number | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const end = useKeptDraft(draft, !editing);
  const list = useRef<ScrollViewInstance>(null);
  /** An exercise just added, to be scrolled to once it's on the page. */
  const added = useRef<number | null>(null);

  const names = draft.exercises.map((e) => e.name);
  const { data: lastTimes } = useDbQuery(
    [GYM_SETS, GYM_WORKOUTS, GYM_EXERCISES],
    (q) => loadLastTimes(q, names, draft.title, draft.startTime),
    `${names.join('|')}|${draft.title}|${draft.startTime}`,
  );

  // Changes to a stored workout aren't kept anywhere, so leaving with some asks first.
  const allowLeaving = usePreventRemove(editing && !saved && draft !== initial, ({ repeat }) => {
    Alert.alert(t.discardTitle, t.discardBody, [
      { text: t.keep, style: 'cancel' },
      {
        text: t.discardEdit,
        style: 'destructive',
        onPress: () => {
          setSaved(true);
          repeat();
        },
      },
    ]);
  });

  const change = (update: (d: WorkoutDraft) => WorkoutDraft) => {
    setProblem(null);
    setDraft(update);
  };
  const setExercises = (update: (list: DraftExercise[]) => DraftExercise[]) => change((d) => ({ ...d, exercises: update(d.exercises) }));

  const tick = (id: number, index: number) => {
    const at = new Date().toISOString();
    change((d) => ({
      ...d,
      lastSetAt: d.exercises.find((e) => e.id === id)?.sets[index]?.done ? d.lastSetAt : at,
      exercises: d.exercises.map((e) => (e.id === id ? { ...e, sets: e.sets.map((s, i) => (i === index ? { ...s, done: !s.done } : s)) } : e)),
    }));
  };
  const move = (index: number, by: -1 | 1) =>
    setExercises((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      if (item) next.splice(index + by, 0, item);
      return next;
    });
  const pick = async (name: string) => {
    const replace = picking?.replace ?? null;
    setPicking(null);
    const sets = setsFor(name, (await loadLastTimes(db, [name], draft.title, draft.startTime)).get(name));
    if (replace === null) added.current = newExercise(draft.exercises, name, sets).id;
    setExercises((now) =>
      replace === null
        ? [...now, newExercise(now, name, sets)]
        : now.map((e) => (e.id === replace ? { ...newExercise(now, name, sets), id: e.id } : e)),
    );
  };
  const showAdded = (id: number, y: number) => {
    if (added.current !== id) return;
    added.current = null;
    list.current?.scrollTo({ y: y - spacing.md, animated: true });
  };

  const leave = () => {
    setSaved(true);
    allowLeaving();
    onDone();
  };
  const save = async () => {
    const result = setsToStore(draft, logKindOf);
    if (!result.ok) {
      setProblem(result.reason === 'nothingDone' ? t.nothingDone : t.invalid(exerciseLabel(result.exercise)));
      return;
    }
    await saveWorkout(
      db,
      { startTime: draft.startTime, endTime: endOf(draft), title: draft.title, note: draft.note.trim() || null, sets: result.sets },
      draft.editing,
    );
    await end();
    leave();
  };
  const discard = () =>
    Alert.alert(t.discardTitle, t.discardBody, [
      { text: t.keep, style: 'cancel' },
      { text: t.discard, style: 'destructive', onPress: () => void end().then(leave) },
    ]);

  const { done, all } = progressOf(draft);
  const date = draft.startTime.slice(0, 10);
  const workout = (
    <KeyboardAvoidingView
      behavior="padding"
      importantForAccessibility={picking ? 'no-hide-descendants' : 'auto'}
      style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScreenHeader title={editing ? t.editTitle : t.title} onBack={onDone} />
      <ScrollView ref={list} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <TextField label={t.name} value={draft.title} onChange={(title) => change((d) => ({ ...d, title }))} />
          <DateStepper date={date} onChange={(day) => change((d) => moveToDay(d, day, new Date()))} />
        </View>
        {draft.exercises.map((e, i) => (
          <View key={e.id} onLayout={(at) => showAdded(e.id, at.nativeEvent.layout.y)}>
            <ExerciseBlock
              exercise={e}
              last={lastTimes?.get(e.name)}
              isFirst={i === 0}
              isLast={i === draft.exercises.length - 1}
              onChange={(changed) => setExercises((now) => now.map((x) => (x.id === e.id ? changed : x)))}
              onTick={(index) => tick(e.id, index)}
              onMove={(by) => move(i, by)}
              onReplace={() => setPicking({ replace: e.id })}
              onRemove={() => setExercises((now) => now.filter((x) => x.id !== e.id))}
            />
          </View>
        ))}
        <Button label={t.addExercise} icon="plus" variant={draft.exercises.length === 0 ? 'primary' : 'secondary'} onPress={() => setPicking({ replace: null })} />
        {draft.exercises.length > 0 ? (
          <TextField label={t.workoutNote} value={draft.note} onChange={(note) => change((d) => ({ ...d, note }))} />
        ) : null}
        {editing ? null : <Button label={t.discard} variant="secondary" onPress={discard} />}
      </ScrollView>
      <View style={[styles.bar, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.md }]}>
        {problem ? (
          <AppText variant="caption" color="danger">
            {problem}
          </AppText>
        ) : null}
        <View style={styles.save}>
          {draft.lastSetAt !== null && date === today() ? <RestClock since={draft.lastSetAt} /> : null}
          <View style={styles.flex}>
            <Button label={editing ? t.saveEdit : t.save(done, all)} icon="check" disabled={all === 0} onPress={() => void save()} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
  // The list of exercises covers the workout, which stays as it was behind it, scrolled to where it was.
  return (
    <View style={styles.fill}>
      {workout}
      {picking ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
          <ExercisePicker onPick={(name) => void pick(name)} onClose={() => setPicking(null)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  card: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  bar: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm, borderTopStartRadius: radius.lg, borderTopEndRadius: radius.lg },
  save: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
