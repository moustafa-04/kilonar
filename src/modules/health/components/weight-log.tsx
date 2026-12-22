import { useState } from 'react';

import { addDays, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDayLong, listText } from '@/core/i18n/format';
import { Segmented } from '@/core/ui/segmented';
import { AppText } from '@/core/ui/text';

import { formatKg } from '../format';
import { listWeighIns } from '../repo/daily-log-repo';
import { healthText } from '../strings';
import { DAILY_LOG } from '../tables';

import { UnreliableDayPicker } from './unreliable-day-picker';
import { WeightEntry } from './weight-entry';

const t = healthText.weight;

/** How many days back a weigh-in can be logged: today, yesterday, the day before. */
type DaysAgo = '0' | '1' | '2';

/** The logging sheet: this morning's weight, starting from the last one; or one of the two days before. */
export function WeightLog({ onDone }: { onDone: () => void }) {
  const [daysAgo, setDaysAgo] = useState<DaysAgo>('0');
  const { data } = useDbQuery([DAILY_LOG], listWeighIns);
  if (!data) return null;

  const date = addDays(today(), -Number(daysAgo));
  const logged = data.find((w) => w.date === date)?.weightKg ?? null;
  const initial = logged ?? data.filter((w) => w.date < date).at(-1)?.weightKg ?? null;

  return (
    <>
      <Segmented options={(['0', '1', '2'] as const).map((d) => ({ value: d, label: t.days[d] }))} value={daysAgo} onChange={setDaysAgo} />
      <AppText variant="caption" color="textMuted">
        {listText([formatDayLong(date), logged === null ? null : t.loggedOn(formatKg(logged))])}
      </AppText>
      <WeightEntry key={`${date}:${initial}`} date={date} initialKg={initial} onDone={onDone} />
      <UnreliableDayPicker key={date} date={date} compact />
    </>
  );
}
