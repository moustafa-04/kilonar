import { router } from 'expo-router';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Pill } from '@/core/ui/pill';

import { ProgramProgress } from '../components/program-progress';
import { programWeek } from '../logic/program';
import { getCurrentProgram } from '../repo/programs-repo';
import { healthText } from '../strings';
import { DAILY_LOG, PROGRAMS } from '../tables';
import { loadWeightOverview } from '../weight-overview';

/** Plan section, first: the running program, how far it has come, and the pace it asks for. */
export function ProgramCard() {
  const date = today();
  const { data } = useDbQuery(
    [PROGRAMS, DAILY_LOG, SETTINGS_TABLE],
    async (db) => {
      const [program, overview] = await Promise.all([getCurrentProgram(db), loadWeightOverview(db, date)]);
      return { program, trendKg: overview.trend.at(-1)?.trendKg ?? null };
    },
    date,
  );
  const program = data?.program;
  if (!program) return null;

  const week = programWeek(program, date);
  const t = healthText.program;
  return (
    <Card
      title={program.name}
      icon="flag-checkered"
      right={<Pill label={week === 0 ? t.notStarted : t.week(week, program.plannedWeeks)} tone="neutral" />}>
      <ProgramProgress program={program} week={week} trendKg={data.trendKg} />
      <Button label={healthText.programForm.edit} icon="pencil" variant="secondary" onPress={() => router.push('/program')} />
    </Card>
  );
}
