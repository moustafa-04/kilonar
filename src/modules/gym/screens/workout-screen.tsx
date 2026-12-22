import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import type { Db } from '@/core/db/types';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatShortDate } from '@/core/i18n/format';
import { sectionHref } from '@/core/today/sections';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ListRow } from '@/core/ui/list-row';
import { ScreenHeader } from '@/core/ui/screen-header';
import { AppText } from '@/core/ui/text';
import { TextField } from '@/core/ui/text-field';
import { spacing, useTheme } from '@/core/ui/theme';

import { variantLabel } from '../format';
import { editDraft, emptyDraft, repeatDraft } from '../logger/build-draft';
import { Logger } from '../logger/logger';
import { progressOf, type WorkoutDraft } from '../logic/workout-draft';
import { loadDraft, loadWorkout, recentWorkouts, saveDraft } from '../repo/workouts-repo';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.logger;

type State =
  | { phase: 'loading' }
  | { phase: 'start' }
  /** Another workout is still open when one is asked for. */
  | { phase: 'open'; draft: WorkoutDraft; from: string }
  | { phase: 'log'; draft: WorkoutDraft };

async function openWorkout(db: Db, from: string | undefined, edit: string | undefined): Promise<State> {
  if (edit !== undefined) {
    const stored = await loadWorkout(db, edit);
    return stored ? { phase: 'log', draft: editDraft(stored) } : { phase: 'start' };
  }
  const draft = await loadDraft(db);
  if (draft) return from === undefined ? { phase: 'log', draft } : { phase: 'open', draft, from };
  const repeated = from === undefined ? null : await repeatDraft(db, from, new Date());
  return repeated ? { phase: 'log', draft: repeated } : { phase: 'start' };
}

const close = () => (router.canGoBack() ? router.back() : router.replace(sectionHref('gym.workout')));

/** Logging a workout: the open one, one like an earlier one (`from`), a stored one to change (`edit`), or a choice of how to start. */
export function WorkoutScreen({ from, edit }: { from?: string; edit?: string }) {
  const db = useDb();
  const [state, setState] = useState<State>({ phase: 'loading' });

  useEffect(() => {
    let cancelled = false;
    void openWorkout(db, from, edit).then((next) => !cancelled && setState(next));
    return () => {
      cancelled = true;
    };
  }, [db, from, edit]);

  const repeat = async (start: string) => {
    const draft = await repeatDraft(db, start, new Date());
    if (draft) setState({ phase: 'log', draft });
  };

  switch (state.phase) {
    case 'loading':
      return null;
    case 'log':
      return <Logger initial={state.draft} onDone={close} />;
    case 'open':
      return (
        <OpenWorkout
          draft={state.draft}
          onResume={() => setState({ phase: 'log', draft: state.draft })}
          onDiscard={() => void saveDraft(db, null).then(() => repeat(state.from))}
        />
      );
    case 'start':
      return <StartWorkout onRepeat={(start) => void repeat(start)} onNew={(title) => setState({ phase: 'log', draft: emptyDraft(title, new Date()) })} />;
  }
}

function OpenWorkout({ draft, onResume, onDiscard }: { draft: WorkoutDraft; onResume: () => void; onDiscard: () => void }) {
  const { colors } = useTheme();
  const { done, all } = progressOf(draft);
  return (
    <ScrollView style={{ backgroundColor: colors.background }}>
      <ScreenHeader title={t.title} onBack={close} />
      <View style={styles.content}>
        <Card title={t.card.running(variantLabel(draft.title.trim()))} icon="timer-outline">
          <AppText color="textMuted">{t.card.progress(done, all)}</AppText>
          <Button label={t.card.resume} icon="play" onPress={onResume} />
          <Button label={t.discard} variant="secondary" onPress={onDiscard} />
        </Card>
      </View>
    </ScrollView>
  );
}

/** Again like an earlier one, or something new. */
function StartWorkout({ onRepeat, onNew }: { onRepeat: (start: string) => void; onNew: (title: string) => void }) {
  const { colors } = useTheme();
  const date = today();
  const [title, setTitle] = useState('');
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS], (db) => recentWorkouts(db, date), date);
  if (!data) return null;
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScreenHeader title={t.title} onBack={close} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {data.length > 0 ? (
          <Card title={t.again} icon="repeat">
            <AppText color="textMuted">{t.againHint}</AppText>
            {data.map((w) => (
              <ListRow
                key={w.startTime}
                title={variantLabel(w.title)}
                subtitle={t.againDetail(formatShortDate(w.date), w.exercises)}
                onPress={() => onRepeat(w.startTime)}
              />
            ))}
          </Card>
        ) : null}
        <Card title={t.fresh} icon="plus-circle-outline">
          <TextField label={t.name} value={title} onChange={setTitle} />
          <AppText variant="caption" color="textMuted">
            {t.nameHint}
          </AppText>
          <Button label={t.begin} icon="play" variant={data.length > 0 ? 'secondary' : 'primary'} onPress={() => onNew(title)} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
});
