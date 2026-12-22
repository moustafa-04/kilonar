import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatDecimal, formatInteger, formatShortDate, formatSigned, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { ProgressBar } from '@/core/ui/progress-bar';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { loadDailyTarget } from '../daily-target-overview';
import { loadPhaseStrip, type PhaseStrip } from '../phase-plan-overview';
import { loadPlanMode, type ReturnWeek, type TravelDay } from '../plan-mode-overview';
import type { DayBalance } from '../logic/daily-target';
import type { SodiumLevel } from '../logic/sodium';
import { healthText } from '../strings';
import { ACTIVITY_DAY, DAILY_LOG, PLANNED_PHASES, PROGRAMS, WEEKLY_CHECKINS } from '../tables';

const t = healthText.dailyTarget;
const kcal = healthText.nutrition.kcal;
/** A shift this small is rounding, not news. */
const NOTICEABLE_KCAL = 10;

function balanceLines(b: DayBalance): string[] {
  const lines: string[] = [];
  if (b.yesterdayKcal !== null && Math.abs(b.yesterdayKcal) >= NOTICEABLE_KCAL) {
    lines.push(t.yesterday(formatSigned(Math.round(b.yesterdayKcal / 10) * 10)));
  }
  if (Math.abs(b.shiftKcal) < NOTICEABLE_KCAL) lines.push(t.onPlan);
  else {
    const week = formatInteger(Math.abs(Math.round(b.balanceKcal / 10) * 10));
    lines.push(
      b.shiftKcal < 0
        ? t.over(week, formatDays(b.daysLeft), formatSigned(b.shiftKcal))
        : t.under(week, formatDays(b.daysLeft), formatSigned(b.shiftKcal)),
    );
  }
  if (Math.abs(b.droppedKcal) >= b.daysLeft * NOTICEABLE_KCAL * 5) {
    lines.push(t.limit(formatInteger(Math.abs(Math.round(b.droppedKcal / 10) * 10))));
  }
  if (b.unknownDays.length > 0) lines.push(t.unknown(formatDays(b.unknownDays.length)));
  return lines;
}

function sodiumLine(s: SodiumLevel): string {
  const grams = (mg: number) => formatDecimal(mg / 1000, 1, 1);
  if (!s.high) return s.usualMg === null ? t.sodium(grams(s.mg)) : t.sodiumUsual(grams(s.mg), grams(s.usualMg));
  return s.waterKg >= 0.1
    ? t.sodiumHigh(grams(s.mg), s.usualMg === null ? null : grams(s.usualMg), formatDecimal(s.waterKg, 1, 1))
    : t.sodiumHighNoUsual(grams(s.mg));
}

/** Food tab, first: how much to eat today, what's eaten, what's left, and why the number moved. */
export function DailyTargetCard() {
  const date = today();
  const { data } = useDbQuery(
    [DAILY_LOG, WEEKLY_CHECKINS, PLANNED_PHASES, PROGRAMS, ACTIVITY_DAY, SETTINGS_TABLE],
    async (db) => ({ day: await loadDailyTarget(db, date), mode: await loadPlanMode(db, date), strip: await loadPhaseStrip(db, date) }),
    date,
  );
  if (!data) return null;
  if (data.mode.travel) return <TravelTargets travel={data.mode.travel} strip={data.strip} />;

  const { balance, eatenKcal, sodium, ramp } = data.day;
  const returnWeek = data.mode.returnWeek;
  if (!balance) {
    return (
      <Card title={t.title} icon="target" accent="energy">
        <StripLine strip={data.strip} />
        <AppText color="textMuted">{t.noTarget}</AppText>
      </Card>
    );
  }

  const eaten = eatenKcal ?? 0;
  const left = balance.targetKcal - eaten;
  return (
    <Card lead>
      <View>
        <AppText variant="caption" color={left < 0 ? 'warning' : 'textMuted'}>
          {left < 0 ? t.overToday : t.leftToday}
        </AppText>
        <AppText variant="hero">
          {formatInteger(Math.abs(left))}{' '}
          <AppText variant="heading" color="textMuted">
            {kcal}
          </AppText>
        </AppText>
      </View>
      <View style={styles.meter}>
        <ProgressBar value={eaten} max={balance.targetKcal} color={left < 0 ? 'warning' : 'energy'} height={14} />
        <View style={styles.ends}>
          <AppText variant="caption">{`${t.eaten} ${eatenKcal === null ? '—' : formatInteger(eaten)}`}</AppText>
          <AppText variant="caption" color="textMuted">
            {`${t.goal} ${formatInteger(balance.targetKcal)}`}
          </AppText>
        </View>
      </View>
      {left < 0 ? (
        <AppText variant="caption" color="warning">
          {t.overNote}
        </AppText>
      ) : null}
      {sodium?.high ? <AppText color="warning">{sodiumLine(sodium)}</AppText> : null}
      {ramp ? (
        <AppText variant="caption" color="primary">
          {healthText.phasePlan.rampToday(ramp.day, ramp.days)}
        </AppText>
      ) : null}
      {returnWeek ? <ReturnWeekLine returnWeek={returnWeek} /> : null}
      <Fold label={t.why}>
        <StripLine strip={data.strip} />
        {balanceLines(balance).map((line) => (
          <AppText key={line} variant="caption" color="textMuted">
            {line}
          </AppText>
        ))}
        {sodium && !sodium.high ? (
          <AppText variant="caption" color="textMuted">
            {sodiumLine(sodium)}
          </AppText>
        ) : null}
      </Fold>
    </Card>
  );
}

/** The phase now and the countdown to the next, on the main screen. */
function StripLine({ strip }: { strip: PhaseStrip | null }) {
  if (!strip) return null;
  const p = healthText.phasePlan;
  return (
    <AppText variant="caption" color="textMuted">
      {listText([
        p.strip(strip.name),
        strip.next && (strip.next.startsIn === 0 ? p.stripNextToday(strip.next.name) : p.stripNext(formatDays(strip.next.startsIn), strip.next.name)),
      ])}
    </AppText>
  );
}

function ReturnWeekLine({ returnWeek }: { returnWeek: ReturnWeek }) {
  if (returnWeek.fullFrom === null || returnWeek.daysLeft === null) return null;
  return (
    <AppText variant="caption" color="primary">
      {healthText.travel.returnWeek(formatDays(returnWeek.daysLeft), formatShortDate(returnWeek.fullFrom))}
    </AppText>
  );
}

/** Travelling: no calorie number, only the day's protein and steps. */
function TravelTargets({ travel, strip }: { travel: TravelDay; strip: PhaseStrip | null }) {
  const tr = healthText.travel;
  const proteinDone = (travel.proteinG ?? 0) >= travel.proteinTargetG;
  const stepsDone = (travel.steps ?? 0) >= travel.stepsTarget;
  return (
    <Card title={listText([tr.title, travel.name])} icon="airplane" accent="energy">
      <StripLine strip={strip} />
      <AppText color="textMuted">{tr.noCounting}</AppText>
      <View style={styles.row}>
        <Stat
          label={tr.protein}
          value={`${formatInteger(travel.proteinTargetG)} ${t.grams}`}
          detail={travel.proteinG === null ? tr.noData : proteinDone ? tr.proteinDone : tr.of(formatInteger(travel.proteinG), formatInteger(travel.proteinTargetG))}
          detailColor={proteinDone ? 'success' : 'textMuted'}
        />
        <Stat
          label={tr.steps}
          value={formatInteger(travel.stepsTarget)}
          detail={travel.steps === null ? tr.noData : stepsDone ? tr.stepsDone : tr.of(formatInteger(travel.steps), formatInteger(travel.stepsTarget))}
          detailColor={stepsDone ? 'success' : 'textMuted'}
        />
      </View>
      <ProgressBar value={travel.proteinG ?? 0} max={travel.proteinTargetG} color={proteinDone ? 'success' : 'energy'} />
      <ProgressBar value={travel.steps ?? 0} max={travel.stepsTarget} color={stepsDone ? 'success' : 'energy'} />
      {travel.endDate !== null && travel.daysLeft !== null ? (
        <AppText variant="caption" color="textMuted">
          {tr.endsIn(formatDays(travel.daysLeft), formatShortDate(travel.endDate))}
        </AppText>
      ) : null}
      {travel.returnWeekNext ? (
        <AppText variant="caption" color="textMuted">
          {tr.returnNext}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  meter: { gap: spacing.sm },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
});
