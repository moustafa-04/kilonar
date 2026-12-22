import { useState } from 'react';

import { monthOf, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, parseDecimal } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { Field } from '@/core/ui/field';
import { NumberField } from '@/core/ui/number-field';
import { Page } from '@/core/ui/page';
import { Segmented } from '@/core/ui/segmented';
import { AppText } from '@/core/ui/text';

import { recalculateCheckIn } from '../checkin';
import { isValidBirthYear, isValidHeight } from '../logic/profile';
import { ACTIVITY_LEVELS, healthSettings } from '../settings';
import { healthText } from '../strings';

const t = healthText.healthSettingsForm;

const TRAINING_DAYS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

type HealthSettings = Awaited<ReturnType<typeof healthSettings.load>>;

export function HealthSettingsScreen() {
  const { data } = useDbQuery([SETTINGS_TABLE], (db) => healthSettings.load(db));
  return <Page>{data ? <SettingsForm initial={data} /> : null}</Page>;
}

function SettingsForm({ initial }: { initial: HealthSettings }) {
  const db = useDb();
  const [sex, setSex] = useState(initial.sex);
  const [height, setHeight] = useState(formatDecimal(initial.heightCm, 0, 1));
  const [birthYear, setBirthYear] = useState(String(initial.birthYear));
  const [activity, setActivity] = useState(initial.activityLevel);
  const [trainingDays, setTrainingDays] = useState<number>(initial.trainingDaysPerWeek);
  const [waistMax, setWaistMax] = useState(formatDecimal(initial.waistMaxCmPerMonth, 1, 2));
  const [intervalDays, setIntervalDays] = useState(String(initial.measurementIntervalDays));
  const [kcalCap, setKcalCap] = useState(String(initial.kcalMaxWeeklyChange));
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const save = async () => {
    const date = today();
    const h = parseDecimal(height);
    const y = parseDecimal(birthYear);
    const w = parseDecimal(waistMax);
    const i = parseDecimal(intervalDays);
    const k = parseDecimal(kcalCap);
    if (
      !isValidHeight(h) ||
      !isValidBirthYear(y, monthOf(date).year) ||
      w === null || w < 0 || w > 5 ||
      i === null || !Number.isInteger(i) || i < 7 || i > 60 ||
      k === null || k < 50 || k > 500
    ) {
      setMessage({ text: t.invalid, ok: false });
      return;
    }
    await healthSettings.save(db, 'sex', sex);
    await healthSettings.save(db, 'heightCm', h);
    await healthSettings.save(db, 'birthYear', y);
    await healthSettings.save(db, 'activityLevel', activity);
    await healthSettings.save(db, 'trainingDaysPerWeek', trainingDays);
    await healthSettings.save(db, 'waistMaxCmPerMonth', w);
    await healthSettings.save(db, 'measurementIntervalDays', i);
    await healthSettings.save(db, 'kcalMaxWeeklyChange', Math.round(k));
    await recalculateCheckIn(db, date);
    setMessage({ text: t.saved, ok: true });
  };

  return (
    <>
      <Card title={t.title} icon="account-outline">
        <Field label={t.sex} hint={t.sexHint}>
          <Segmented
            options={(['male', 'female'] as const).map((value) => ({ value, label: t.sexes[value] }))}
            value={sex}
            onChange={setSex}
          />
        </Field>
        <NumberField label={t.height} unit={healthText.measurements.cm} value={height} onChange={setHeight} />
        <NumberField label={t.birthYear} value={birthYear} onChange={setBirthYear} />
        <Field label={t.activity}>
          <ChipGroup
            options={ACTIVITY_LEVELS.map((value) => ({ value, label: t.activityLevels[value] }))}
            value={activity}
            onChange={setActivity}
          />
        </Field>
        <Field label={t.trainingDays} hint={t.activityHint}>
          <ChipGroup options={TRAINING_DAYS.map((value) => ({ value, label: String(value) }))} value={trainingDays} onChange={setTrainingDays} />
        </Field>
      </Card>

      <Card title={t.rules} icon="tune-variant">
        <NumberField label={t.waistMax} unit={t.waistMaxUnit} value={waistMax} onChange={setWaistMax} />
        <NumberField label={t.interval} unit={t.intervalUnit} value={intervalDays} onChange={setIntervalDays} />
        <NumberField label={t.kcalCap} unit={t.kcalCapUnit} value={kcalCap} onChange={setKcalCap} />
      </Card>

      {message ? (
        <AppText variant="caption" color={message.ok ? 'success' : 'danger'}>
          {message.text}
        </AppText>
      ) : null}
      <Button label={t.save} icon="check" onPress={() => void save()} />
    </>
  );
}
