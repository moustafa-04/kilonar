import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { formatDate, formatDays, listText } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { DateStepper } from '@/core/ui/date-stepper';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing, useTheme } from '@/core/ui/theme';

import type { LimitCheck, ProgramForecast } from '../forecast-overview';
import { excludedTodayText, excludedWaistText, formatWorth, guardBasis } from '../limit-guard-text';
import type { Arrival } from '../logic/forecast';
import { LIMIT_RULES } from '../logic/limit-guard';
import { healthSettings } from '../settings';
import { healthText } from '../strings';

const g = healthText.forecast.guard;
/** How far ahead a phase can be kept on by hand. */
const MAX_HOLD_DAYS = 365;
const DEFAULT_HOLD_DAYS = 14;
const STATUS_COLORS: Record<LimitCheck['status'], ColorName> = {
  clear: 'textMuted',
  held: 'textMuted',
  insufficient: 'textMuted',
  near: 'text',
  confirmed: 'warning',
};

/**
 * In the forecast card: what the limit alerts stand on (the clean trend weight,
 * the clean waist average, readings left out and why), where each limit
 * stands, and keeping the phase on by hand until a chosen day.
 */
export function LimitGuardSection({ data, date }: { data: ProgramForecast; date: IsoDate }) {
  const db = useDb();
  const { colors } = useTheme();
  const [picking, setPicking] = useState(false);
  const [until, setUntil] = useState(() => addDays(date, DEFAULT_HOLD_DAYS));
  const { guard, fat, weight, program } = data;
  const hasFat = guard.fat !== null;

  const excludedToday = excludedTodayText(guard, date);
  const excludedWaist = hasFat ? excludedWaistText(guard, date) : null;
  const statusLine = (check: LimitCheck | null, label: string, arrival: Arrival | null | undefined, isFat: boolean) => {
    if (!check || check.status === 'clear' || check.status === 'held') return null;
    const s = g.status;
    const left = arrival?.kind === 'on' ? formatDays(Math.max(1, daysBetween(date, arrival.date))) : null;
    const text =
      check.status === 'confirmed'
        ? s.confirmed(LIMIT_RULES.persistDays)
        : check.status === 'insufficient'
          ? isFat
            ? s.unsure(formatWorth(guard.waist?.recentWorth ?? 0), LIMIT_RULES.cleanWaists, LIMIT_RULES.cleanWindowDays)
            : s.unsureWeight
          : check.streakDays > 0 || left === null
            ? s.at(formatDays(Math.max(1, check.streakDays)), LIMIT_RULES.persistDays)
            : s.near(left);
    return (
      <AppText color={STATUS_COLORS[check.status]}>
        {label}: {text}
      </AppText>
    );
  };

  const hold = async (value: IsoDate | null) => {
    setPicking(false);
    await healthSettings.save(db, 'phaseHold', value === null ? null : { programId: program.id, until: value });
  };

  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      <AppText variant="label" color="textMuted">
        {g.title}
      </AppText>
      <AppText variant="caption" color="textMuted">
        {listText([
          guardBasis(guard, hasFat),
          hasFat && guard.waist && g.recent(formatWorth(guard.waist.recentWorth), LIMIT_RULES.cleanWaists, LIMIT_RULES.cleanWindowDays),
        ])}
      </AppText>
      {excludedToday ? (
        <AppText variant="caption" color="warning">
          {excludedToday}
        </AppText>
      ) : null}
      {excludedWaist ? (
        <AppText variant="caption" color="textMuted">
          {excludedWaist}
        </AppText>
      ) : null}
      {statusLine(guard.fat, program.type === 'bulk' ? g.fat : g.fatGoal, fat?.limit?.arrival, true)}
      {statusLine(guard.goal, g.goal, weight.goal?.current, false)}

      {guard.holdUntil ? (
        <>
          <AppText variant="caption">{g.held(formatDate(guard.holdUntil))}</AppText>
          <Button label={g.endHold} icon="close" variant="secondary" onPress={() => void hold(null)} />
        </>
      ) : picking ? (
        <>
          <AppText variant="caption" color="textMuted">
            {g.extendUntil}
          </AppText>
          <DateStepper date={until} max={addDays(date, MAX_HOLD_DAYS)} onChange={(d) => setUntil(d > date ? d : addDays(date, 1))} />
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button label={g.extendConfirm} icon="check" onPress={() => void hold(until)} />
            </View>
            <View style={styles.flex}>
              <Button label={g.cancel} variant="secondary" onPress={() => setPicking(false)} />
            </View>
          </View>
        </>
      ) : (
        <Button label={g.extend} icon="calendar-arrow-right" variant="secondary" onPress={() => setPicking(true)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  box: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.sm },
});
