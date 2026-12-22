import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { type IsoDate, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatShortDate, parseDecimal } from '@/core/i18n/format';
import { useFeatures } from '@/core/settings/core-settings-context';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ChoiceRow } from '@/core/ui/choice-row';
import { DateStepper } from '@/core/ui/date-stepper';
import { NumberField } from '@/core/ui/number-field';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';
import { ToggleChips } from '@/core/ui/toggle-chips';

import { UnreliableDayPicker } from '../components/unreliable-day-picker';
import {
  deleteMeasurement,
  getMeasurement,
  isValidMeasurementCm,
  MEASUREMENT_MAX_CM,
  MEASUREMENT_MIN_CM,
  saveMeasurement,
} from '../repo/measurements-repo';
import { bowelStateFor } from '../repo/digestion-repo';
import { healthSettings, type Sex } from '../settings';
import { healthText } from '../strings';
import { DIGESTION_LOG, MEASUREMENTS } from '../tables';
import { type BowelState, fieldsFor, type Measurement, type MeasurementField, type WaistState } from '../types';

const t = healthText.measurements;
const BOWEL_STATES = (['before', 'after'] as const).map((value) => ({ value, label: t.bowelState[value] }));
const WAIST_STATES = (['relaxed', 'bloated'] as const).map((value) => ({ value, label: t.waistState[value] }));

/** Add or edit the measurements of one day. Opens on `initialDate`, or today. */
export function MeasurementScreen({ initialDate }: { initialDate?: IsoDate }) {
  const [date, setDate] = useState(initialDate ?? today());
  const { data } = useDbQuery(
    [MEASUREMENTS, DIGESTION_LOG],
    async (db) => {
      const [measurement, bowel, settings] = await Promise.all([getMeasurement(db, date), bowelStateFor(db, date), healthSettings.load(db)]);
      return { date, measurement, bowel, sex: settings.sex };
    },
    date,
  );
  // Wait until the loaded data belongs to the selected day, so the form never shows another day's values.
  const current = data?.date === date ? data : null;

  return (
    <Page>
      <Stack.Screen options={{ title: current?.measurement ? t.editTitle : t.newTitle }} />
      <Card title={t.date} icon="calendar">
        <DateStepper date={date} onChange={setDate} />
      </Card>
      {current ? (
        <MeasurementForm
          key={`${date}:${current.measurement ? 'edit' : 'new'}`}
          date={date}
          existing={current.measurement}
          bowel={current.bowel}
          sex={current.sex}
        />
      ) : null}
      <Card title={healthText.unreliable.title} icon="alert-circle-outline">
        <UnreliableDayPicker date={date} titled />
      </Card>
    </Page>
  );
}

function MeasurementForm({ date, existing, bowel, sex }: { date: IsoDate; existing: Measurement | null; bowel: BowelState | null; sex: Sex }) {
  const db = useDb();
  const asksBathroom = useFeatures().includes('digestion');
  const fields = fieldsFor(sex);
  const [values, setValues] = useState<Record<MeasurementField, string>>(() => {
    const text = (cm: number | null | undefined) => (cm == null ? '' : formatDecimal(cm, 1, 1));
    return {
      waistCm: text(existing?.waistCm),
      neckCm: text(existing?.neckCm),
      hipCm: text(existing?.hipCm),
      chestCm: text(existing?.chestCm),
      armCm: text(existing?.armCm),
      thighCm: text(existing?.thighCm),
      calfCm: text(existing?.calfCm),
    };
  });
  const [waistState, setWaistState] = useState<WaistState | null>(existing?.waistState ?? null);
  // Filled in from the day's bathroom log; the tape may have come at another moment than the scale, so it can be changed.
  const [bowelState, setBowelState] = useState<BowelState | null>(existing?.bowelState ?? bowel);
  const [error, setError] = useState<string | null>(null);

  const setField = (field: MeasurementField, text: string) => {
    setValues((prev) => ({ ...prev, [field]: text }));
    setError(null);
  };

  const save = async () => {
    const parsed = {} as Record<MeasurementField, number | null>;
    for (const field of fields) {
      const text = values[field].trim();
      const cm = text === '' ? null : parseDecimal(text);
      if (text !== '' && (cm === null || !isValidMeasurementCm(cm))) {
        setError(t.outOfRange(MEASUREMENT_MIN_CM, MEASUREMENT_MAX_CM));
        return;
      }
      parsed[field] = cm;
    }
    if (fields.every((field) => parsed[field] === null)) {
      setError(t.atLeastOne);
      return;
    }
    // A part that isn't asked for keeps what it had.
    const hipCm = fields.includes('hipCm') ? parsed.hipCm : existing?.hipCm;
    await saveMeasurement(db, { date, ...parsed, hipCm, waistState, bowelState });
    router.back();
  };

  const confirmDelete = () => {
    Alert.alert(t.deleteTitle, t.deleteBody(formatShortDate(date)), [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.delete,
        style: 'destructive',
        onPress: async () => {
          await deleteMeasurement(db, date);
          router.back();
        },
      },
    ]);
  };

  // Two fields per row.
  const rows = fields.flatMap((_, i) => (i % 2 === 0 ? [fields.slice(i, i + 2)] : []));

  return (
    <Card title={healthText.measurements.title} icon="tape-measure">
      <AppText variant="caption" color="textMuted">
        {t.hint[sex]}
      </AppText>
      {rows.map((row) => (
        <View key={row.join()} style={styles.row}>
          {row.map((field) => (
            <NumberField
              key={field}
              label={t.fields[field]}
              unit={t.cm}
              value={values[field]}
              onChange={(text) => setField(field, text)}
            />
          ))}
        </View>
      ))}
      <View style={styles.state}>
        <AppText variant="label" color="textMuted">
          {t.waistState.title}
        </AppText>
        <ToggleChips
          options={WAIST_STATES}
          selected={waistState ? [waistState] : []}
          onToggle={(value) => setWaistState(waistState === value ? null : value)}
        />
        <AppText variant="caption" color="textMuted">
          {t.waistState.hint}
        </AppText>
      </View>
      {asksBathroom ? (
        <View style={styles.state}>
          <ChoiceRow label={t.bowelState.title} options={BOWEL_STATES} value={bowelState} onChange={setBowelState} />
          <AppText variant="caption" color="textMuted">
            {t.bowelState.hint}
          </AppText>
        </View>
      ) : null}
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
      <Button label={t.save} icon="check" onPress={() => void save()} />
      {existing ? <Button label={t.delete} icon="trash-can-outline" variant="secondary" onPress={confirmDelete} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  state: { gap: spacing.sm },
});
