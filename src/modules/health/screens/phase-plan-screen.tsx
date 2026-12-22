import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addDays, type IsoDate, monthOf, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import type { Db } from '@/core/db/types';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDate, formatDecimal, formatShortDate, parseDecimal } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { DateJumper } from '@/core/ui/date-jumper';
import { NumberField } from '@/core/ui/number-field';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';
import { TextField } from '@/core/ui/text-field';
import { spacing } from '@/core/ui/theme';

import { type GoalBody, unsafeProgram } from '../logic/healthy-weight';
import { bandFor, type PhaseDraft, phaseTimeline, planSteps } from '../logic/phase-plan';
import { DEFAULT_RATES, inputFromBand } from '../logic/projection';
import { PHASE_RULES } from '../logic/rules';
import { applyDuePhases } from '../phase-plan-overview';
import { phaseTitle } from '../phase-plan-text';
import { latestWeightOnOrBefore } from '../repo/daily-log-repo';
import { deletePlannedPhase, listPlannedPhases, savePlannedPhase, setPhaseEnd, validatePhase } from '../repo/phase-plan-repo';
import { getCurrentProgram } from '../repo/programs-repo';
import { healthSettings } from '../settings';
import { healthText } from '../strings';
import { PLANNED_PHASES, PROGRAMS } from '../tables';
import { PHASE_KINDS, type PhaseKind, type PlannedPhase, PROGRAM_TYPE_OF } from '../types';

const t = healthText.phasePlan;
const f = healthText.programForm;
const KIND_OPTIONS = PHASE_KINDS.map((value) => ({ value, label: t.kinds[value] }));
const RAMP_OPTIONS = PHASE_RULES.rampChoices.map((value) => ({ value, label: t.rampDays(value) }));
const END_OPTIONS = [
  { value: 'next' as const, label: t.untilNext },
  { value: 'date' as const, label: t.setEnd },
];
/** Bulk and cut take a band; plain maintenance a margin; a diet break and the return use maintenance as is. */
const hasRates = (kind: PhaseKind) => kind === 'bulk' || kind === 'cut' || kind === 'maintain';

type Mode = { kind: 'view' } | { kind: 'edit'; phase: PlannedPhase } | { kind: 'new' } | { kind: 'end'; phase: PlannedPhase };

async function loadScreen(db: Db, date: IsoDate) {
  const [phases, program, weightKg, settings] = await Promise.all([
    listPlannedPhases(db),
    getCurrentProgram(db),
    latestWeightOnOrBefore(db, date),
    healthSettings.load(db),
  ]);
  const body: GoalBody = { heightCm: settings.heightCm, birthYear: settings.birthYear, weightKg };
  return { phases, steps: planSteps(phases), timeline: phaseTimeline(phases, program, date), weightKg, body, rampDays: settings.phaseRampDays };
}

/** The plan: the phases by date; each becomes the running program on its day, its calories reached gradually. */
export function PhasePlanScreen() {
  const db = useDb();
  const date = today();
  const { data } = useDbQuery([PLANNED_PHASES, PROGRAMS, SETTINGS_TABLE], (d) => loadScreen(d, date), date);
  const [mode, setMode] = useState<Mode>({ kind: 'view' });
  if (!data) return null;
  const when = (d: IsoDate) => (monthOf(d).year === monthOf(date).year ? formatShortDate(d) : formatDate(d));
  const { timeline } = data;

  const afterSave = async () => {
    // A phase set to start today (or earlier) starts now, not at the next launch.
    await applyDuePhases(db, date);
    setMode({ kind: 'view' });
  };

  if (mode.kind === 'end') {
    return (
      <Page>
        <EndForm
          phase={mode.phase}
          next={data.phases.find((p) => p.startDate > mode.phase.startDate) ?? null}
          minDate={date}
          onSave={async (end) => {
            await setPhaseEnd(db, mode.phase.id, end);
            await afterSave();
          }}
          onCancel={() => setMode({ kind: 'view' })}
        />
      </Page>
    );
  }

  if (mode.kind !== 'view') {
    const editing = mode.kind === 'edit' ? mode.phase : null;
    const last = data.phases.at(-1);
    const kind: PhaseKind = editing?.kind ?? 'cut';
    const start = editing?.startDate ?? addDays(last?.endDate ?? last?.startDate ?? date, last ? 1 : 7);
    return (
      <Page>
        <PhaseForm
          title={editing ? t.editPhase : t.newPhase}
          initial={{
            name: editing?.name ?? '',
            kind,
            startDate: start < date ? date : start,
            endDate: editing?.endDate ?? null,
            rates: editing ? inputFromBand(PROGRAM_TYPE_OF[kind], editing.rateMinPct, editing.rateMaxPct) : DEFAULT_RATES[PROGRAM_TYPE_OF[kind]],
          }}
          others={data.phases.filter((p) => p.id !== editing?.id)}
          minDate={date}
          weightKg={data.weightKg}
          body={data.body}
          onSave={async (draft) => {
            await savePlannedPhase(db, draft, editing?.id ?? null);
            await afterSave();
          }}
          onDelete={
            editing
              ? async () => {
                  await deletePlannedPhase(db, editing.id);
                  setMode({ kind: 'view' });
                }
              : null
          }
          onCancel={() => setMode({ kind: 'view' })}
        />
      </Page>
    );
  }

  const running = timeline.current?.step?.kind === 'phase' ? timeline.current.step.phase : null;
  const ahead = data.steps.filter((s) => s.programId === null);

  return (
    <Page>
      {timeline.current ? (
        <Card title={t.current} icon="flag-checkered">
          <AppText variant="heading">
            {phaseTitle({ name: timeline.current.program.name, kind: timeline.current.step?.phaseKind ?? timeline.current.program.type })}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {timeline.current.endDate === null ? t.open : f.period(when(timeline.current.program.startDate), when(timeline.current.endDate))}
          </AppText>
          {running ? <Button label={t.editEnd} icon="calendar-end" variant="secondary" onPress={() => setMode({ kind: 'end', phase: running })} /> : null}
        </Card>
      ) : null}

      <Card title={t.title} icon="calendar-clock">
        {ahead.length === 0 ? <AppText color="textMuted">{t.empty}</AppText> : null}
        {ahead.map((step) =>
          step.kind === 'gap' ? (
            <AppText key={`gap-${step.phase.id}`} variant="caption" color="textMuted">
              {t.gapHint(when(step.startDate), step.endDate === null ? null : when(step.endDate))}
            </AppText>
          ) : (
            <View key={step.phase.id} style={styles.phase}>
              <View style={styles.flex}>
                <AppText>{phaseTitle(step.phase)}</AppText>
                <AppText variant="caption" color="textMuted">
                  {step.endDate === null ? t.openFrom(when(step.startDate)) : f.period(when(step.startDate), when(step.endDate))}
                </AppText>
              </View>
              <View>
                <Button label={t.editOne} icon="pencil" variant="secondary" onPress={() => setMode({ kind: 'edit', phase: step.phase })} />
              </View>
            </View>
          ),
        )}
        <Button label={t.add} icon="plus" onPress={() => setMode({ kind: 'new' })} />
      </Card>

      <Card title={t.ramp} icon="stairs-up">
        <ChipGroup options={RAMP_OPTIONS} value={data.rampDays} onChange={(v) => void healthSettings.save(db, 'phaseRampDays', v)} />
        <AppText variant="caption" color="textMuted">
          {t.auto}
        </AppText>
      </Card>
    </Page>
  );
}

interface FormValues {
  name: string;
  kind: PhaseKind;
  startDate: IsoDate;
  endDate: IsoDate | null;
  rates: { low: number; high: number };
}

function PhaseForm({
  title,
  initial,
  others,
  minDate,
  weightKg,
  body,
  onSave,
  onDelete,
  onCancel,
}: {
  title: string;
  initial: FormValues;
  others: readonly PlannedPhase[];
  minDate: IsoDate;
  weightKg: number | null;
  body: GoalBody;
  onSave: (draft: PhaseDraft) => Promise<void>;
  onDelete: (() => Promise<void>) | null;
  onCancel: () => void;
}) {
  const text = (value: number) => formatDecimal(value, 0, 2);
  const [name, setName] = useState(initial.name);
  const [kind, setKind] = useState(initial.kind);
  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState<IsoDate | null>(initial.endDate);
  const [low, setLow] = useState(text(initial.rates.low));
  const [high, setHigh] = useState(text(initial.rates.high));
  const [error, setError] = useState<string | null>(null);
  const type = PROGRAM_TYPE_OF[kind];

  const changeKind = (next: PhaseKind) => {
    setKind(next);
    if (name.trim() === '' || name === t.kinds[kind]) setName(t.kinds[next]);
    const rates = DEFAULT_RATES[PROGRAM_TYPE_OF[next]];
    setLow(text(rates.low));
    setHigh(text(rates.high));
  };
  const lowPct = type === 'maintain' ? 0 : (parseDecimal(low) ?? NaN);
  const highPct = parseDecimal(high) ?? NaN;

  const save = async () => {
    const band = bandFor(kind, lowPct, highPct);
    const draft: PhaseDraft = { name, kind, startDate, endDate, ...band };
    const problem = Number.isNaN(band.rateMinPct) || Number.isNaN(band.rateMaxPct) ? 'rate' : validatePhase(draft, others);
    // What the weight will be by then isn't known; the weekly target watches it.
    const unsafe = problem ? null : unsafeProgram({ type, ...band }, { ...body, weightKg: null }, monthOf(startDate).year);
    if (problem || unsafe) {
      setError(problem ? t.errors[problem] : unsafe ? healthText.unsafeProgram[unsafe] : null);
      return;
    }
    await onSave(draft);
  };

  return (
    <Card title={title} icon="calendar-edit">
      <TextField label={t.name} value={name} onChange={setName} />
      <AppText variant="caption" color="textMuted">
        {t.kind}
      </AppText>
      <ChipGroup options={KIND_OPTIONS} value={kind} onChange={changeKind} />
      {t.kindHints[kind] ? (
        <AppText variant="caption" color="textMuted">
          {t.kindHints[kind]}
        </AppText>
      ) : null}
      <AppText variant="caption" color="textMuted">
        {t.startDate}
      </AppText>
      <DateJumper
        date={startDate}
        onChange={(d) => {
          setStartDate(d);
          if (endDate !== null && endDate < d) setEndDate(d);
        }}
        min={minDate}
        max={addDays(minDate, PHASE_RULES.maxAheadDays)}
      />
      <AppText variant="caption" color="textMuted">
        {t.endDate}
      </AppText>
      <ChipGroup options={END_OPTIONS} value={endDate === null ? 'next' : 'date'} onChange={(v) => setEndDate(v === 'next' ? null : addDays(startDate, 27))} />
      {endDate !== null ? (
        <DateJumper date={endDate} onChange={setEndDate} min={startDate} max={addDays(minDate, PHASE_RULES.maxAheadDays)} />
      ) : null}
      {hasRates(kind) ? (
        <>
          <AppText variant="caption" color="textMuted">
            {t.rate}
          </AppText>
          <View style={styles.row}>
            {type !== 'maintain' ? <NumberField label={f.rateLow} unit={f.rateUnit} value={low} onChange={setLow} /> : null}
            <NumberField label={type === 'maintain' ? f.rateMaintain : f.rateHigh} unit={f.rateUnit} value={high} onChange={setHigh} />
          </View>
          {weightKg !== null && type !== 'maintain' && !Number.isNaN(lowPct) && !Number.isNaN(highPct) ? (
            <AppText variant="caption" color="textMuted">
              {t.rateKg(formatDecimal((Math.min(lowPct, highPct) * weightKg) / 100, 1, 2), formatDecimal((Math.max(lowPct, highPct) * weightKg) / 100, 1, 2))}
            </AppText>
          ) : null}
        </>
      ) : null}
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button label={f.save} icon="check" onPress={() => void save()} />
        </View>
        <View style={styles.flex}>
          <Button label={f.cancel} variant="secondary" onPress={onCancel} />
        </View>
      </View>
      {onDelete ? <Button label={t.delete} icon="delete-outline" variant="secondary" onPress={() => void onDelete()} /> : null}
    </Card>
  );
}

/** The running phase: only its last day can change. */
function EndForm({
  phase,
  next,
  minDate,
  onSave,
  onCancel,
}: {
  phase: PlannedPhase;
  next: PlannedPhase | null;
  minDate: IsoDate;
  onSave: (end: IsoDate | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [endDate, setEndDate] = useState<IsoDate | null>(phase.endDate);
  const max = next ? addDays(next.startDate, -1) : addDays(minDate, PHASE_RULES.maxAheadDays);
  return (
    <Card title={phaseTitle(phase)} icon="calendar-end">
      <AppText variant="caption" color="textMuted">
        {t.runningOnlyEnd}
      </AppText>
      <ChipGroup options={END_OPTIONS} value={endDate === null ? 'next' : 'date'} onChange={(v) => setEndDate(v === 'next' ? null : phase.endDate ?? minDate)} />
      {endDate !== null ? <DateJumper date={endDate} onChange={setEndDate} min={minDate} max={max < minDate ? minDate : max} /> : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button label={f.save} icon="check" onPress={() => void onSave(endDate)} />
        </View>
        <View style={styles.flex}>
          <Button label={f.cancel} variant="secondary" onPress={onCancel} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  phase: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
});
