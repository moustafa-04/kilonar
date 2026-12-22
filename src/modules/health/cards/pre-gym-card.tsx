import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDuration, formatInteger, formatNumber, formatTime, listText } from '@/core/i18n/format';
import type { WorkoutFocus } from '@/core/modules/types';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { Pill, type PillTone } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing } from '@/core/ui/theme';

import { carbRange, type FuelLevel, type PreGymBriefing, type ReadinessBadge } from '../logic/pre-gym';
import { loadPreGym, type PreGymOverview } from '../pre-gym-overview';
import { healthSettings } from '../settings';
import { healthText } from '../strings';
import { ACTIVITY_DAY, DAILY_LOG, WEEKLY_CHECKINS } from '../tables';

const t = healthText.preGym;
const LRM = '‎';

const TONES: Record<FuelLevel, PillTone> = { good: 'success', low: 'warning', veryLow: 'danger' };
const BADGE_COLORS: Record<ReadinessBadge, ColorName> = { go: 'success', charge: 'warning', empty: 'danger' };
const FOCUS_OPTIONS = (['push', 'pull', 'legs', 'upper', 'full', 'rest'] as const).map((value) => ({ value, label: t.focus[value] }));

/** Minutes after midnight → "18:50", kept left-to-right inside Arabic text. */
const clock = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${LRM}${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Gym tab, first: carbs, sodium and steps so far against what today's workout needs, and one thing to do. */
export function PreGymCard() {
  const db = useDb();
  const date = today();
  const [picking, setPicking] = useState(false);
  const { data } = useDbQuery([DAILY_LOG, ACTIVITY_DAY, WEEKLY_CHECKINS, SETTINGS_TABLE], (d) => loadPreGym(d, date), date);
  if (!data) return null;

  const pick = async (focus: WorkoutFocus | 'rest') => {
    setPicking(false);
    await healthSettings.save(db, 'preGymChoice', { date, focus });
  };
  const focusLabel = data.trainingDay ? t.focus[data.focus ?? 'upper'] : t.focus.rest;
  const change = (
    <Pressable accessibilityRole="button" onPress={() => setPicking((p) => !p)} hitSlop={8}>
      <AppText variant="label" color="primary">
        {focusLabel} ▾
      </AppText>
    </Pressable>
  );

  return (
    <Card title={t.title} icon="lightning-bolt" accent="energy" right={change}>
      {picking ? <ChipGroup options={FOCUS_OPTIONS} value={data.trainingDay ? (data.focus ?? 'upper') : 'rest'} onChange={(f) => void pick(f)} /> : null}
      {!data.trainingDay ? (
        <>
          <AppText color="textMuted">{data.scheduleKnown || data.chosen ? t.restDay : t.noSchedule}</AppText>
          {!picking ? <Button label={t.trainToday} icon="dumbbell" variant="secondary" onPress={() => setPicking(true)} /> : null}
        </>
      ) : data.done || data.briefing.phase === 'after' ? (
        <AppText color="textMuted">{data.done ? t.done : t.after(data.startMin === null ? '' : clock(data.startMin))}</AppText>
      ) : (
        <Briefing data={data} briefing={data.briefing} />
      )}
    </Card>
  );
}

function Briefing({ data, briefing: b }: { data: PreGymOverview; briefing: PreGymBriefing }) {
  const early = b.phase === 'early';
  // Hours ahead, the day's food is still coming: amounts, not colors.
  const tone = (level: FuelLevel): PillTone => (early ? 'neutral' : TONES[level]);
  const color: ColorName = early ? 'textMuted' : BADGE_COLORS[b.badge];
  const minutesLeft = data.startMin === null ? null : data.startMin - (new Date().getHours() * 60 + new Date().getMinutes());

  return (
    <View style={styles.body}>
      <Callout
        label={early && minutesLeft !== null && data.startMin !== null ? t.early(formatDuration(minutesLeft), clock(data.startMin)) : t.badge[b.badge]}
        tone={early ? 'text' : color}>
        {tipText(b, data.startMin, early)}
      </Callout>
      <View style={styles.pills}>
        <Pill
          tone={tone(b.carbs.level)}
          label={t.carbs(formatNumber(b.carbs.eatenG, 0), b.carbs.targetG === null ? null : formatNumber(b.carbs.targetG, 0))}
        />
        <Pill tone={tone(b.sodium.level)} label={t.sodium(formatInteger(b.sodium.eatenMg), formatInteger(b.sodium.targetMg))} />
        <Pill tone={tone(b.steps.level)} label={b.steps.steps === null ? t.noSteps : t.steps(formatInteger(b.steps.steps))} />
      </View>
      <AppText variant="caption" color="textMuted">
        {listText([
          data.title ? t.routine(data.title) : null,
          data.chosen ? t.chosen : null,
          data.syncedAt ? t.synced(formatTime(data.syncedAt)) : null,
          b.sodium.usualKnown ? null : t.noUsualSodium,
        ])}
      </AppText>
    </View>
  );
}

/** One sentence with the numbers: what to add, and by when. */
function tipText(b: PreGymBriefing, startMin: number | null, early: boolean): string {
  if (b.badge === 'go') return t.tip.go;
  const parts: string[] = [];
  if (b.addCarbsG >= 5) {
    const [low, high] = carbRange(b.addCarbsG);
    parts.push(t.tip.carbs(low, high));
  }
  if (b.addSodiumMg > 0) parts.push(b.addSodiumMg >= 400 ? t.tip.saltQuarter : t.tip.saltPinch);
  if (parts.length === 0) return t.tip.go;
  const by = startMin === null ? t.tip.hourBefore : early ? t.tip.before(clock(startMin - 60)) : t.tip.hourBeforeAt(clock(startMin - 60));
  return t.tip.say(b.steps.level === 'low' && b.steps.steps !== null ? formatInteger(b.steps.steps) : null, parts, by);
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
