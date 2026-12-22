import { useState } from 'react';

import { type IsoDate, today } from '@/core/dates';
import { Button } from '@/core/ui/button';
import { DateStepper } from '@/core/ui/date-stepper';

import { healthText } from '../strings';

import { UnreliableDayPicker } from './unreliable-day-picker';

/** The logging sheet: a sick, bloated, salty or short-sleep day, kept out of the limit checks. */
export function UnreliableLog({ onDone }: { onDone: () => void }) {
  const [date, setDate] = useState<IsoDate>(today());
  return (
    <>
      <DateStepper date={date} onChange={setDate} />
      <UnreliableDayPicker date={date} />
      <Button label={healthText.quick.done} icon="check" onPress={onDone} />
    </>
  );
}
