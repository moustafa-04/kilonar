import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { IsoDate } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { Button } from '@/core/ui/button';
import { AppText } from '@/core/ui/text';
import { ToggleChips } from '@/core/ui/toggle-chips';
import { spacing } from '@/core/ui/theme';

import { getUnreliableDay, saveUnreliableDay } from '../repo/unreliable-days-repo';
import { healthText } from '../strings';
import { UNRELIABLE_DAYS } from '../tables';
import { UNRELIABLE_REASONS, type UnreliableReason } from '../types';

const t = healthText.unreliable;
const OPTIONS = UNRELIABLE_REASONS.map((value) => ({ value, label: t.reasons[value] }));

/**
 * Marks a day as unreliable for the scale and the tape (sick, bloated, salty
 * food, short sleep): its weight and waist stay out of the limit checks.
 * `compact`: a single button until the day is marked or the button is pressed.
 * `titled`: whatever it sits in already asks the question.
 */
export function UnreliableDayPicker({ date, compact = false, titled = false }: { date: IsoDate; compact?: boolean; titled?: boolean }) {
  const db = useDb();
  const [open, setOpen] = useState(false);
  const { data } = useDbQuery([UNRELIABLE_DAYS], async (d) => ({ date, reasons: await getUnreliableDay(d, date) }), date);
  // Only the selected day's reasons, never another day's while it loads.
  if (data?.date !== date) return null;
  const reasons = data.reasons;

  if (compact && reasons.length === 0 && !open) {
    return <Button label={t.ask} icon="alert-circle-outline" variant="secondary" onPress={() => setOpen(true)} />;
  }

  const toggle = (reason: UnreliableReason) =>
    void saveUnreliableDay(db, date, reasons.includes(reason) ? reasons.filter((r) => r !== reason) : [...reasons, reason]);

  return (
    <View style={styles.box}>
      {titled ? null : (
        <AppText variant="label" color="textMuted">
          {t.title}
        </AppText>
      )}
      <ToggleChips options={OPTIONS} selected={reasons} onToggle={toggle} />
      <AppText variant="caption" color="textMuted">
        {t.hint}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
});
