import { router } from 'expo-router';

import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { useFeatures } from '@/core/settings/core-settings-context';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { ListRow } from '@/core/ui/list-row';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';

import { type DumbbellLogging, gymSettings } from '../settings';
import { gymText } from '../strings';

const t = gymText.settings;
const OPTIONS: readonly DumbbellLogging[] = ['each', 'both'];

/** How dumbbells are written down, and the way to the strength goal and the Hevy import. */
export function GymSettingsScreen() {
  const db = useDb();
  const features = useFeatures();
  const { data } = useDbQuery([SETTINGS_TABLE], gymSettings.load);
  if (!data) return null;
  return (
    <Page>
      <Card title={t.dumbbells} icon="dumbbell">
        <AppText color="textMuted">{t.dumbbellsHint}</AppText>
        <ChipGroup
          options={OPTIONS.map((value) => ({ value, label: t.dumbbellOptions[value] }))}
          value={data.dumbbells}
          onChange={(value) => void gymSettings.save(db, 'dumbbells', value)}
        />
      </Card>
      <Card>
        {features.includes('strengthGoal') ? <ListRow icon="weight-lifter" title={gymText.goal.ask} onPress={() => router.push('/strength-goal')} /> : null}
        <ListRow icon="file-upload-outline" title={gymText.import.title} onPress={() => router.push('/gym-import')} />
      </Card>
    </Page>
  );
}
