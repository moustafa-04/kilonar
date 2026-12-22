import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { type IsoDate, monthOf, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import type { Db } from '@/core/db/types';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatShortDate, listText, parseDecimal } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { DateStepper } from '@/core/ui/date-stepper';
import { NumberField } from '@/core/ui/number-field';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';
import { TextField } from '@/core/ui/text-field';
import { radius, spacing, useTheme } from '@/core/ui/theme';

import { recalculateCheckIn } from '../checkin';
import { ProgramProgress } from '../components/program-progress';
import { type GoalBody, unsafeProgram } from '../logic/healthy-weight';
import { programWeek } from '../logic/program';
import { bandFromInput, DEFAULT_RATES, inputFromBand } from '../logic/projection';
import { healthSettings } from '../settings';
import { DAILY_LOG, PROGRAMS } from '../tables';
import {
  getCurrentProgram,
  listPrograms,
  plannedEndDate,
  type ProgramInput,
  startProgram,
  updateProgram,
  validateProgram,
} from '../repo/programs-repo';
import { healthText } from '../strings';
import type { Program, ProgramType } from '../types';
import { loadWeightOverview } from '../weight-overview';

const t = healthText.programForm;

const TYPE_OPTIONS = (['bulk', 'cut', 'maintain'] as const).map((value) => ({
  value,
  label: healthText.programTypes[value],
}));

/** What usually follows: a break at the same weight after losing, losing after gaining. */
const NEXT_TYPE: Record<ProgramType, ProgramType> = { cut: 'maintain', bulk: 'cut', maintain: 'cut' };

type Mode = { kind: 'view' } | { kind: 'edit'; program: Program } | { kind: 'new' };

export function ProgramScreen() {
  const date = today();
  const { data } = useDbQuery(
    [PROGRAMS, DAILY_LOG, SETTINGS_TABLE],
    async (db) => {
      const [programs, current, overview, settings] = await Promise.all([
        listPrograms(db),
        getCurrentProgram(db),
        loadWeightOverview(db, date),
        healthSettings.load(db),
      ]);
      const trendKg = overview.trend.at(-1)?.trendKg ?? null;
      const body: GoalBody = { heightCm: settings.heightCm, birthYear: settings.birthYear, weightKg: trendKg };
      return { programs, current, trendKg, body };
    },
    date,
  );
  const [mode, setMode] = useState<Mode>({ kind: 'view' });
  if (!data) return null;

  if (mode.kind !== 'view') {
    const p = mode.kind === 'edit' ? mode.program : null;
    const type: ProgramType = p?.type ?? NEXT_TYPE[data.current?.type ?? 'maintain'];
    return (
      <Page>
        <ProgramForm
          isNew={mode.kind === 'new'}
          body={data.body}
          initial={{
            name: p?.name ?? '',
            type,
            startDate: p?.startDate ?? date,
            startWeightKg: p?.startWeightKg ?? data.trendKg,
            rates: p ? inputFromBand(p.type, p.rateMinPct, p.rateMaxPct) : DEFAULT_RATES[type],
            plannedWeeks: p?.plannedWeeks ?? null,
            goalWeightKg: p?.goalWeightKg ?? null,
            goalBfPct: p?.goalBfPct ?? null,
          }}
          onSave={async (db, input) => {
            if (mode.kind === 'edit') await updateProgram(db, mode.program.id, input);
            else await startProgram(db, input);
            await recalculateCheckIn(db, date);
            setMode({ kind: 'view' });
          }}
          onCancel={() => setMode({ kind: 'view' })}
        />
      </Page>
    );
  }

  const past = data.programs.filter((p) => p.endDate !== null).reverse();

  return (
    <Page>
      <Card title={t.current} icon="flag-checkered">
        {data.current ? (
          <ProgramSummary program={data.current} date={date} trendKg={data.trendKg} />
        ) : (
          <AppText color="textMuted">{t.none}</AppText>
        )}
        {data.current ? (
          <Button
            label={t.edit}
            icon="pencil"
            variant="secondary"
            onPress={() => data.current && setMode({ kind: 'edit', program: data.current })}
          />
        ) : null}
        <Button label={t.startNew} icon="plus" onPress={() => setMode({ kind: 'new' })} />
        <AppText variant="caption" color="textMuted">
          {t.startNewHint}
        </AppText>
      </Card>

      {past.length > 0 ? (
        <Card title={t.history} icon="history">
          {past.map((p) => (
            <View key={p.id} style={styles.historyRow}>
              <AppText style={styles.flex}>
                {listText([p.name, healthText.programTypes[p.type]])}
              </AppText>
              <AppText variant="caption" color="textMuted">
                {t.period(formatShortDate(p.startDate), formatShortDate(p.endDate ?? p.startDate))}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}
    </Page>
  );
}

function ProgramSummary({ program, date, trendKg }: { program: Program; date: IsoDate; trendKg: number | null }) {
  const end = plannedEndDate(program);
  const week = programWeek(program, date);
  const type = healthText.programTypes[program.type];
  return (
    <>
      <View>
        <AppText variant="heading">{program.name === type ? type : listText([program.name, type])}</AppText>
        <AppText variant="label" color="primary">
          {listText([
            week === 0 ? healthText.program.notStarted : healthText.program.week(week, program.plannedWeeks),
            end !== null && t.until(formatShortDate(end)),
          ])}
        </AppText>
      </View>
      <ProgramProgress program={program} week={week} trendKg={trendKg} />
    </>
  );
}

interface FormValues {
  name: string;
  type: ProgramType;
  startDate: IsoDate;
  startWeightKg: number | null;
  rates: { low: number; high: number };
  plannedWeeks: number | null;
  goalWeightKg: number | null;
  goalBfPct: number | null;
}

function ProgramForm({
  isNew,
  body,
  initial,
  onSave,
  onCancel,
}: {
  isNew: boolean;
  body: GoalBody;
  initial: FormValues;
  onSave: (db: Db, input: ProgramInput) => Promise<void>;
  onCancel: () => void;
}) {
  const db = useDb();
  const { colors } = useTheme();
  const text = (value: number | null) => (value === null ? '' : formatDecimal(value, 0, 2));
  const [name, setName] = useState(initial.name);
  const [type, setType] = useState(initial.type);
  const [startDate, setStartDate] = useState(initial.startDate);
  const [startWeight, setStartWeight] = useState(text(initial.startWeightKg));
  const [low, setLow] = useState(text(initial.rates.low));
  const [high, setHigh] = useState(text(initial.rates.high));
  const [weeks, setWeeks] = useState(text(initial.plannedWeeks));
  const [goalWeight, setGoalWeight] = useState(text(initial.goalWeightKg));
  const [goalBf, setGoalBf] = useState(text(initial.goalBfPct));
  const [error, setError] = useState<string | null>(null);

  const changeType = (next: ProgramType) => {
    setType(next);
    if (isNew) {
      setLow(text(DEFAULT_RATES[next].low));
      setHigh(text(DEFAULT_RATES[next].high));
    }
  };

  const optional = (value: string) => (value.trim() === '' ? null : parseDecimal(value));
  const startKg = parseDecimal(startWeight);
  /** A weekly % of the starting weight in kilograms, which says more than the percentage. */
  const inKg = (pct: string) => {
    const value = parseDecimal(pct);
    return value === null || startKg === null ? null : formatDecimal((value * startKg) / 100, 0, 2);
  };
  const [lowKg, highKg] = [inKg(low), inKg(high)];
  const rateKg = highKg === null ? null : type === 'maintain' ? `±${highKg}` : lowKg === null ? null : `${lowKg}–${highKg}`;

  const save = async () => {
    const band = bandFromInput(type, type === 'maintain' ? 0 : (parseDecimal(low) ?? NaN), parseDecimal(high) ?? NaN);
    const maintain = type === 'maintain';
    const input: ProgramInput = {
      // Unnamed, it goes by its type.
      name: name.trim() === '' ? healthText.programTypes[type] : name,
      type,
      startDate,
      startWeightKg: parseDecimal(startWeight) ?? NaN,
      ...band,
      plannedWeeks: optional(weeks),
      goalWeightKg: maintain ? null : optional(goalWeight),
      goalBfPct: maintain ? null : optional(goalBf),
      notes: null,
    };
    const problem =
      Number.isNaN(band.rateMinPct) || Number.isNaN(band.rateMaxPct) ? 'rate' : validateProgram(input);
    const unsafe = problem ? null : unsafeProgram(input, body, monthOf(today()).year);
    if (problem || unsafe) {
      setError(problem ? t.errors[problem] : unsafe ? healthText.unsafeProgram[unsafe] : null);
      return;
    }
    await onSave(db, input);
  };

  return (
    <Card title={isNew ? t.newProgram : t.edit} icon="flag-checkered">
      <TextField label={`${t.name} (${t.optional})`} value={name} onChange={setName} />
      <AppText variant="caption" color="textMuted">
        {t.type}
      </AppText>
      <ChipGroup options={TYPE_OPTIONS} value={type} onChange={changeType} />
      <AppText variant="caption" color="textMuted">
        {t.startDate}
      </AppText>
      <View style={[styles.stepper, { backgroundColor: colors.surfaceMuted }]}>
        <DateStepper date={startDate} onChange={setStartDate} />
      </View>
      <NumberField label={t.startWeight} unit={healthText.kg} value={startWeight} onChange={setStartWeight} />
      <View style={styles.row}>
        {type !== 'maintain' ? <NumberField label={t.rateLow} unit={t.rateUnit} value={low} onChange={setLow} /> : null}
        <NumberField
          label={type === 'maintain' ? t.rateMaintain : t.rateHigh}
          unit={t.rateUnit}
          value={high}
          onChange={setHigh}
        />
      </View>
      {rateKg === null ? null : (
        <AppText variant="caption" color="textMuted">
          {t.rateInKg(rateKg)}
        </AppText>
      )}
      {type !== 'maintain' ? (
        <View style={styles.row}>
          <NumberField label={t.goalWeight} unit={listText([healthText.kg, t.optional])} value={goalWeight} onChange={setGoalWeight} />
          <NumberField label={t.goalBf} unit={listText(['%', t.optional])} value={goalBf} onChange={setGoalBf} />
        </View>
      ) : null}
      <NumberField label={t.plannedWeeks} unit={t.optional} value={weeks} onChange={setWeeks} />
      {type === 'bulk' ? (
        <AppText variant="caption" color="textMuted">
          {t.goalBfBulkHint}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button label={t.save} icon="check" onPress={() => void save()} />
        </View>
        <View style={styles.flex}>
          <Button label={t.cancel} variant="secondary" onPress={onCancel} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  stepper: { borderRadius: radius.md },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
});
