import { useState } from 'react';

import { type IsoDate, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { Card } from '@/core/ui/card';
import { DateStepper } from '@/core/ui/date-stepper';

import { BathroomEntry } from '../components/bathroom-entry';
import { loadBathroom } from '../digestion-overview';
import { healthText } from '../strings';
import { DAILY_LOG, DIGESTION_LOG, DIGESTION_SUPPLEMENTS, MEASUREMENTS, UNRELIABLE_DAYS } from '../tables';

const t = healthText.bathroom;

/** Body tab, under the weight: the bathroom and bloating in a few taps. Their 30 days are in the food tab's digestion section. */
export function BathroomCard() {
  const now = today();
  const [date, setDate] = useState<IsoDate>(now);
  const { data } = useDbQuery(
    [DIGESTION_LOG, DIGESTION_SUPPLEMENTS, UNRELIABLE_DAYS, MEASUREMENTS, DAILY_LOG],
    (d) => loadBathroom(d, date, now),
    `${date}|${now}`,
  );
  // Only the chosen day's entry, never another day's while it loads.
  if (data?.date !== date) return null;

  return (
    <Card
      title={t.title}
      icon="stomach"
      accent="digestion"
      note={t.optional}
      right={<DateStepper date={date} onChange={setDate} compact />}>
      <BathroomEntry data={data} />
    </Card>
  );
}
