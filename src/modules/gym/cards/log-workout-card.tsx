import { router } from 'expo-router';

import { useDbQuery } from '@/core/db/use-db-query';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ProgressBar } from '@/core/ui/progress-bar';
import { AppText } from '@/core/ui/text';

import { variantLabel } from '../format';
import { progressOf } from '../logic/workout-draft';
import { loadDraft } from '../repo/workouts-repo';
import { gymText } from '../strings';
import { GYM_DRAFT } from '../tables';

const t = gymText.logger.card;

/** Workout section, first: start logging a workout, or go back to the one that's open. */
export function LogWorkoutCard() {
  const { data, loading } = useDbQuery([GYM_DRAFT], loadDraft);
  if (loading) return null;
  const open = () => router.push('/workout');
  if (!data) {
    return (
      <Card title={t.title} icon="pencil-plus-outline">
        <AppText color="textMuted">{t.body}</AppText>
        <Button label={t.start} icon="plus" onPress={open} />
      </Card>
    );
  }
  const { done, all } = progressOf(data);
  return (
    <Card title={t.running(variantLabel(data.title.trim()))} icon="timer-outline">
      <ProgressBar value={done} max={Math.max(1, all)} color="primary" />
      <AppText color="textMuted">{t.progress(done, all)}</AppText>
      <Button label={t.resume} icon="play" onPress={open} />
    </Card>
  );
}
