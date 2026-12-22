import { useState } from 'react';

import { type IsoDate, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { Button } from '@/core/ui/button';
import { DateStepper } from '@/core/ui/date-stepper';
import { AppText } from '@/core/ui/text';

import { loadBathroom } from '../digestion-overview';
import { healthText } from '../strings';
import { DAILY_LOG, DIGESTION_LOG, DIGESTION_SUPPLEMENTS, MEASUREMENTS, UNRELIABLE_DAYS } from '../tables';

import { BathroomEntry } from './bathroom-entry';

/** The logging sheet: the bathroom and bloating of a day, each answer saved as it's tapped. */
export function BathroomLog({ onDone }: { onDone: () => void }) {
  const now = today();
  const [date, setDate] = useState<IsoDate>(now);
  const { data } = useDbQuery(
    [DIGESTION_LOG, DIGESTION_SUPPLEMENTS, UNRELIABLE_DAYS, MEASUREMENTS, DAILY_LOG],
    (d) => loadBathroom(d, date, now),
    `${date}|${now}`,
  );
  return (
    <>
      <DateStepper date={date} onChange={setDate} />
      {/* Only the chosen day's answers, never another day's while they load. */}
      {data?.date === date ? <BathroomEntry data={data} /> : null}
      <AppText variant="caption" color="textMuted">
        {healthText.bathroom.optional}
      </AppText>
      <Button label={healthText.quick.done} icon="check" onPress={onDone} />
    </>
  );
}
