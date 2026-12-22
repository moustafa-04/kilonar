import { router } from 'expo-router';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatShortDate } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { AppText } from '@/core/ui/text';

import { gymSettings } from '../settings';
import { gymText } from '../strings';

const t = gymText.import;

/** Log section, last: the last Hevy import, and a way to bring in another file. */
export function ImportCard() {
  const { data } = useDbQuery([SETTINGS_TABLE], async (db) => ({ last: (await gymSettings.load(db)).lastImport }));
  if (!data) return null;
  const { last } = data;
  return (
    <Card title={t.title} icon="file-upload-outline" note={t.howTo}>
      <AppText color="textMuted">{last ? t.last(formatShortDate(today(new Date(last.importedAt))), last.workouts, last.sets) : t.never}</AppText>
      <Button label={t.open} icon="file-upload-outline" variant="secondary" onPress={() => router.push('/gym-import')} />
    </Card>
  );
}
