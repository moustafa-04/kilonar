import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { daysBetween, type IsoDate, monthOf, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDate, formatDays, formatDecimal, formatNumber, formatShortDate, formatSigned, formatWeeks, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing } from '@/core/ui/theme';

import { LimitGuardSection } from '../components/limit-guard-section';
import { NextPhaseSection } from '../components/next-phase-section';
import { loadProgramForecast, type ProgramForecast } from '../forecast-overview';
import type { Arrival } from '../logic/forecast';
import { LIMIT_RULES } from '../logic/limit-guard';
import { advanceNextStep } from '../phase-plan-overview';
import { healthText } from '../strings';
import { DAILY_LOG, MEASUREMENTS, PLANNED_PHASES, PROGRAMS, UNRELIABLE_DAYS, WEEKLY_CHECKINS } from '../tables';

const t = healthText.forecast;
const kg = (value: number) => formatNumber(value, 1);
const pct = (value: number) => formatNumber(value, 1);

/** Body: where the program is heading at today's pace — the weight, the body fat, and what comes first. */
export function ForecastCard() {
  const date = today();
  const { data } = useDbQuery(
    [DAILY_LOG, MEASUREMENTS, PROGRAMS, WEEKLY_CHECKINS, UNRELIABLE_DAYS, PLANNED_PHASES, SETTINGS_TABLE],
    (db) => loadProgramForecast(db, date),
    date,
  );
  if (!data) return null;

  const { weight, fat, program } = data;
  // Holding a weight, with nothing planned after it: there is nowhere to head to.
  if (program.type === 'maintain' && !weight.end && !weight.goal && !data.next && !data.plannedNext) return null;

  const bulk = program.type === 'bulk';
  // The usual program: a goal weight and no other limit, so nothing to come first.
  const goalOnly = weight.goal !== null && weight.end === null && !fat?.limit;
  // The year only when it isn't this one.
  const when = (d: IsoDate) => (monthOf(d).year === monthOf(date).year ? formatShortDate(d) : formatDate(d));
  const span = (d: IsoDate) => {
    const days = daysBetween(date, d);
    return days < 14 ? formatDays(Math.max(1, days)) : formatWeeks(Math.round(days / 7));
  };
  const arrival = (a: Arrival | null, never: string, missing: string) =>
    a === null ? missing : a.kind === 'reached' ? t.reached : a.kind === 'never' ? never : t.on(when(a.date), span(a.date));
  const missingGoal = program.type !== 'maintain' && program.goalWeightKg === null && program.goalBfPct === null;

  return (
    <Card title={t.title} icon="crystal-ball" accent="weight" note={fat?.rough ? `${t.rough} ${t.method}` : t.method}>
      {goalOnly ? <ToGoal data={data} when={when} span={span} /> : <Verdict data={data} when={when} />}

      {weight.end ? (
        <>
          <AppText variant="caption" color="textMuted">
            {t.atEnd(when(weight.end.date), span(weight.end.date))}
          </AppText>
          <View style={styles.row}>
            <Stat
              label={t.weight}
              value={weight.end.currentKg === null ? '—' : `≈ ${kg(weight.end.currentKg)} ${healthText.kg}`}
              detail={t.band(kg(weight.end.minKg), kg(weight.end.maxKg))}
            />
            {fat ? (
              <Stat
                label={t.bodyFat}
                value={fat.endPct === null ? '—' : `≈ ${pct(fat.endPct)}%`}
                detail={t.now(`${pct(fat.pct)}%`)}
              />
            ) : null}
          </View>
        </>
      ) : null}

      <Fold label={t.details}>
      <View style={styles.lines}>
        <AppText variant="caption" color="textMuted">
          {listText([
            weight.ratePct === null
              ? t.noPace
              : t.pace(formatSigned(weight.ratePct, 2), formatSigned((weight.ratePct / 100) * weight.fromKg, 2)),
            fat?.waistCmPerMonth != null && t.waistPace(formatSigned(fat.waistCmPerMonth, 1)),
          ])}
        </AppText>
        {weight.goal && !goalOnly ? (
          <Line
            label={t.goalWeight(formatDecimal(weight.goal.weightKg, 0, 1))}
            value={arrival(weight.goal.current, t.goalNever, t.noPaceShort)}
            detail={
              weight.goal.band[0].kind === 'on' && weight.goal.band[1].kind === 'on'
                ? t.goalBand(when(weight.goal.band[0].date), when(weight.goal.band[1].date))
                : undefined
            }
          />
        ) : null}
        {fat?.limit ? (
          <Line
            label={(bulk ? t.fatLimit : t.fatGoal)(formatDecimal(fat.limit.pct, 0, 1))}
            value={arrival(fat.limit.arrival, t.fatNever, t.noWaistPace)}
            detail={t.atWaist(formatNumber(fat.limit.waistCm, 1), formatDecimal(fat.waistCm, 0, 1))}
          />
        ) : null}
      </View>

      {data.guard.fat || data.guard.goal ? <LimitGuardSection data={data} date={date} /> : null}
      </Fold>
      {data.next ? <NextPhaseSection plan={data.next} tdee={data.tdee} /> : null}
      {data.advance ? <AdvanceSection advance={data.advance} when={when} date={date} /> : null}
      {data.plannedNext ? (
        <AppText variant="caption" color="textMuted">
          {t.plannedNext(
            data.plannedNext.name,
            when(data.plannedNext.startDate),
            data.plannedNext.startsIn === 0 ? null : span(data.plannedNext.startDate),
          )}
        </AppText>
      ) : null}
      {data.fatMissing && program.goalBfPct !== null ? (
        <AppText variant="caption" color="textMuted">
          {t.fatMissing[data.fatMissing]}
        </AppText>
      ) : null}
      {missingGoal ? (
        <>
          <AppText variant="caption" color="textMuted">
            {t.setGoal}
          </AppText>
          <Button label={t.openProgram} icon="pencil" variant="secondary" onPress={() => router.push('/program')} />
        </>
      ) : null}
    </Card>
  );
}

/** A goal weight alone: when it comes, at the person's own pace and at the target's. */
function ToGoal({ data, when, span }: { data: ProgramForecast; when: (d: IsoDate) => string; span: (d: IsoDate) => string }) {
  const goal = data.weight.goal;
  if (!goal) return null;
  const check = data.guard.goal;
  const label = t.toGoal.label(formatDecimal(goal.weightKg, 0, 1));
  if (goal.current?.kind === 'reached' || check?.status === 'confirmed') {
    const pending = check !== null && check.status !== 'confirmed' && check.status !== 'held';
    return (
      <Callout label={label} tone={pending ? 'text' : 'success'}>
        {pending ? t.stop.goalPending(LIMIT_RULES.persistDays) : t.stop.goalReached}
      </Callout>
    );
  }
  const [first, last] = goal.band;
  const band = first.kind === 'on' && last.kind === 'on' ? t.toGoal.band(when(first.date), when(last.date)) : null;
  const own =
    goal.current?.kind === 'on'
      ? t.toGoal.on(when(goal.current.date), span(goal.current.date))
      : goal.current?.kind === 'never'
        ? t.toGoal.never
        : data.judgedFrom !== null
          ? t.toGoal.early(when(data.judgedFrom))
          : t.toGoal.noPace;
  return (
    <Callout label={label} tone={goal.current?.kind === 'never' ? 'warning' : 'primary'}>
      {/* Their own pace first once there is one; until then the target's says more. */}
      {(goal.current ? [own, band] : [band, own]).filter((line) => line !== null).join(' ')}
    </Callout>
  );
}

/** The one sentence: what the program runs into first. Only when there is something besides the planned end. */
function Verdict({ data, when }: { data: ProgramForecast; when: (d: IsoDate) => string }) {
  const { stop, weight, fat, program, guard } = data;
  if (!stop || (!weight.goal && !fat?.limit)) return null;

  const bulk = program.type === 'bulk';
  // At the limit on the clean numbers, but not for long enough yet to call it.
  const check = stop.what === 'fat' ? guard.fat : stop.what === 'goal' ? guard.goal : null;
  const pending = stop.date === null && check !== null && check.status !== 'confirmed' && check.status !== 'held';
  const weightThen = stop.weightKg === null ? null : kg(stop.weightKg);
  let color: ColorName = 'textMuted';
  let label: string;
  let text: string;
  if (stop.what === 'fat') {
    color = pending ? 'text' : bulk ? 'warning' : 'success';
    label = bulk ? t.stop.fatLabel : t.stop.fatGoalLabel;
    text = pending
      ? t.stop.fatPending(LIMIT_RULES.persistDays)
      : stop.date === null
        ? bulk
          ? t.stop.fatReached
          : t.stop.fatGoalReached
        : t.stop.fatOn(when(stop.date), weightThen);
  } else if (stop.what === 'goal') {
    color = pending ? 'text' : 'success';
    label = t.stop.goalLabel;
    text = pending ? t.stop.goalPending(LIMIT_RULES.persistDays) : stop.date === null ? t.stop.goalReached : t.stop.goalOn(when(stop.date));
  } else {
    label = t.stop.endLabel;
    text = t.stop.endOn(when(stop.date ?? data.weight.end?.date ?? ''), weightThen);
  }
  return (
    <Callout label={label} tone={color}>
      {text}
    </Callout>
  );
}

function Line({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <View>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      <AppText variant="label">{value}</AppText>
      {detail ? (
        <AppText variant="caption" color="textMuted">
          {detail}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  lines: { gap: spacing.sm },
});

/** The fat limit came before the bulk's planned end: bring the next step forward, on a tap. */
function AdvanceSection({ advance, when, date }: { advance: NonNullable<ProgramForecast['advance']>; when: (d: IsoDate) => string; date: IsoDate }) {
  const db = useDb();
  const [done, setDone] = useState<string | null>(null);
  const p = healthText.phasePlan;
  return (
    <Callout label={p.advanceTitle} tone="warning">
      {done !== null ? (
        <AppText>{p.advanced(done)}</AppText>
      ) : (
        <>
          <AppText>{p.advanceText(advance.name, when(advance.startDate))}</AppText>
          <Button
            label={p.advance(advance.name)}
            icon="fast-forward"
            onPress={() =>
              void advanceNextStep(db, date).then((step) => {
                if (step) setDone(advance.name);
              })
            }
          />
        </>
      )}
    </Callout>
  );
}
