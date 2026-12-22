import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { SectionCards } from '@/core/today/module-cards';
import { TabScreen } from '@/core/today/tab-screen';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { EmptyState } from '@/core/ui/empty-state';

import { CompareCard } from '../components/compare-card';
import { LevelsCard } from '../components/levels-card';
import { ExercisesCard, PrsCard } from '../components/record-cards';
import { VolumeCard } from '../components/volume-card';
import { WeekCard } from '../components/week-card';
import { type GymOverview, loadGymOverview } from '../gym-overview';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

/** The gym: today's workout, strength, volume, records, and the log. Volume and records share one loaded overview. */
export function GymScreen() {
  const date = today();
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS, SETTINGS_TABLE], (db) => loadGymOverview(db, date), date);
  const withData = (render: (overview: GymOverview) => ReactNode) => (data ? data.hasData ? render(data) : <NoData /> : null);

  return (
    <TabScreen
      tab="gym"
      title={coreText.tabs.gym}
      content={{
        workout: <SectionCards section="gym.workout" />,
        strength: <SectionCards section="gym.strength" />,
        volume: withData((overview) => (
          <>
            <WeekCard overview={overview} />
            <VolumeCard overview={overview} />
            <CompareCard overview={overview} />
          </>
        )),
        records: withData((overview) => (
          <>
            <PrsCard overview={overview} />
            <LevelsCard overview={overview} />
            <ExercisesCard overview={overview} />
          </>
        )),
        log: <SectionCards section="gym.log" />,
      }}
    />
  );
}

function NoData() {
  return (
    <Card>
      <EmptyState icon="dumbbell" title={gymText.emptyTitle} body={gymText.emptyBody} />
      <Button label={gymText.logger.card.start} icon="plus" onPress={() => router.push('/workout')} />
      <Button label={gymText.import.title} icon="file-upload-outline" variant="secondary" onPress={() => router.push('/gym-import')} />
    </Card>
  );
}
