import { StyleSheet, View } from 'react-native';

import { useDb } from '@/core/db/db-provider';
import { formatDecimal, listText } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { ChoiceRow } from '@/core/ui/choice-row';
import { ScoreSlider } from '@/core/ui/score-slider';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import type { BathroomOverview } from '../digestion-overview';
import { DIGESTION_RULES } from '../logic/digestion';
import { saveDigestionDay } from '../repo/digestion-repo';
import { setWaistState } from '../repo/measurements-repo';
import { getUnreliableDay, saveUnreliableDay } from '../repo/unreliable-days-repo';
import { healthText } from '../strings';
import { CONSISTENCIES, type DigestionDay, VISIT_TIMES } from '../types';

const t = healthText.bathroom;
const YES_NO = [
  { value: 'yes', label: t.yes },
  { value: 'no', label: t.no },
] as const;
const VISITS = VISIT_TIMES.map((value) => ({ value, label: t.visits[value] }));
const KINDS = CONSISTENCIES.map((value) => ({ value, label: t.kinds[value] }));

const asChoice = (value: boolean | null) => (value === null ? null : value ? 'yes' : 'no');
const asFlag = (value: 'yes' | 'no' | null) => (value === null ? null : value === 'yes');

/** The day's bathroom log: every answer saved as it's tapped, every one optional. */
export function BathroomEntry({ data }: { data: BathroomOverview }) {
  const db = useDb();
  const { day } = data;
  const save = (patch: Partial<DigestionDay>) => void saveDigestionDay(db, { ...day, ...patch });

  return (
    <View style={styles.box}>
      <ChoiceRow label={t.went} options={YES_NO} value={asChoice(day.bowel)} onChange={(v) => save({ bowel: asFlag(v) })} />
      {day.bowel ? (
        <>
          <ChoiceRow label={t.when} options={VISITS} value={day.visit} onChange={(v) => save({ visit: v })} />
          <ChoiceRow label={t.consistency} options={KINDS} value={day.consistency} onChange={(v) => save({ consistency: v })} />
          <ChoiceRow label={t.complete} options={YES_NO} value={asChoice(day.complete)} onChange={(v) => save({ complete: asFlag(v) })} />
        </>
      ) : null}
      <View style={styles.bloat}>
        <View style={styles.bloatLabel}>
          <AppText variant="label" color="textMuted">
            {t.bloat}
          </AppText>
        </View>
        <View style={styles.flex}>
          <ScoreSlider
            value={day.bloat}
            min={0}
            max={5}
            label={listText([t.bloat, t.bloatRange])}
            onChange={(v) => save({ bloat: v === day.bloat ? null : v })}
          />
        </View>
      </View>
      <HighBloat data={data} />
    </View>
  );
}

/** A bad belly makes the day's tape (and scale) doubtful: offer to mark the waist measurement bloated. */
function HighBloat({ data }: { data: BathroomOverview }) {
  const db = useDb();
  const d = healthText.digestion;
  if ((data.day.bloat ?? 0) < DIGESTION_RULES.highBloat) return null;
  const { waist } = data;
  if (waist?.bloated || (!waist && data.unreliable)) {
    return (
      <AppText variant="caption" color="textMuted">
        {waist ? d.markedWaist : d.markedDay}
      </AppText>
    );
  }
  const markDay = async () => {
    const reasons = await getUnreliableDay(db, data.date);
    await saveUnreliableDay(db, data.date, [...reasons, 'bloated']);
  };
  return (
    <View style={styles.box}>
      <AppText variant="caption" color="warning">
        {d.highBloat}
      </AppText>
      <Button
        label={waist ? d.markWaist(formatDecimal(waist.cm, 0, 1)) : d.markDay}
        icon="alert-circle-outline"
        variant="secondary"
        onPress={() => void (waist ? setWaistState(db, data.date, 'bloated') : markDay())}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm + 2 },
  bloat: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bloatLabel: { width: 92 },
  flex: { flex: 1 },
});
