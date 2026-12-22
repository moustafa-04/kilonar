import { router } from 'expo-router';
import { useState } from 'react';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, parseDecimal } from '@/core/i18n/format';
import { sectionHref } from '@/core/today/sections';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { NumberField } from '@/core/ui/number-field';
import { Page } from '@/core/ui/page';
import { ScreenHeader } from '@/core/ui/screen-header';
import { AppText } from '@/core/ui/text';

import { exerciseLabel } from '../catalog';
import { ExercisePicker } from '../logger/exercise-picker';
import { gymSettings } from '../settings';
import { loadStrengthGoal, type StrengthGoalOverview } from '../strength-goal-overview';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.goal;
/** A goal outside these is a typing mistake. */
const MIN_KG = 5;
const MAX_KG = 500;

const close = () => (router.canGoBack() ? router.back() : router.replace(sectionHref('gym.strength')));

/** Choosing the lift and the weight to work towards. */
export function StrengthGoalScreen() {
  const date = today();
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS], (db) => loadStrengthGoal(db, date), date);
  return data ? <GoalForm overview={data} /> : null;
}

function GoalForm({ overview }: { overview: StrengthGoalOverview }) {
  const db = useDb();
  const { road, lifts } = overview;
  const [exercise, setExercise] = useState(road?.exercise ?? lifts[0] ?? '');
  const [target, setTarget] = useState(road ? formatDecimal(road.goalKg, 0, 2) : '');
  const [picking, setPicking] = useState(false);
  const [invalid, setInvalid] = useState(false);

  if (picking) {
    return (
      <ExercisePicker
        onPick={(name) => {
          setExercise(name);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    );
  }

  const save = async () => {
    const kg = parseDecimal(target);
    if (kg === null || kg < MIN_KG || kg > MAX_KG) {
      setInvalid(true);
      return;
    }
    await gymSettings.save(db, 'strengthGoal', { exercise, kg });
    close();
  };
  const remove = async () => {
    await gymSettings.save(db, 'strengthGoal', null);
    close();
  };

  return (
    <>
      <ScreenHeader title={t.ask} onBack={close} />
      <Page>
        <Card title={t.exercise} icon="weight-lifter">
          <ChipGroup options={[...new Set([exercise, ...lifts])].map((name) => ({ value: name, label: exerciseLabel(name) }))} value={exercise} onChange={setExercise} />
          <Button label={t.otherExercise} icon="magnify" variant="secondary" onPress={() => setPicking(true)} />
        </Card>
        <Card title={t.target} icon="flag-outline">
          <NumberField label={t.target} value={target} unit={gymText.kg} onChange={setTarget} />
          {invalid ? (
            <AppText variant="caption" color="danger">
              {t.invalid}
            </AppText>
          ) : null}
          <Button label={t.save} icon="check" onPress={() => void save()} />
          {road ? <Button label={t.remove} variant="secondary" onPress={() => void remove()} /> : null}
        </Card>
      </Page>
    </>
  );
}
