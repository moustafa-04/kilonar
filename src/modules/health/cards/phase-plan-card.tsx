import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { type IsoDate, monthOf, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDate, formatDays, formatShortDate } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { loadPhasePlan } from '../phase-plan-overview';
import { phaseTitle, stepName } from '../phase-plan-text';
import { healthText } from '../strings';
import { PLANNED_PHASES, PROGRAMS } from '../tables';

const t = healthText.phasePlan;

/** Body: the running phase, a countdown to the next one, and the rest of the plan. */
export function PhasePlanCard() {
  const date = today();
  const { data } = useDbQuery([PLANNED_PHASES, PROGRAMS], (db) => loadPhasePlan(db, date), date);
  if (!data) return null;
  // The year only when it isn't this one.
  const when = (d: IsoDate) => (monthOf(d).year === monthOf(date).year ? formatShortDate(d) : formatDate(d));
  const { current, next, upcoming } = data;

  if (!next && !current?.step) {
    return (
      <Card title={t.title} icon="calendar-clock">
        <AppText color="textMuted">{t.empty}</AppText>
        <Button label={t.plan} icon="calendar-edit" variant="secondary" onPress={() => router.push('/phases')} />
      </Card>
    );
  }

  return (
    <Card title={t.title} icon="calendar-clock" note={t.auto}>
      {next ? (
        next.startsIn === 0 ? (
          <AppText variant="heading" color="primary">
            {t.startsToday(stepName(next.step))}
          </AppText>
        ) : (
          <View>
            <AppText variant="heading" color="primary">
              {t.countdown(formatDays(next.startsIn), stepName(next.step))}
            </AppText>
            <AppText variant="caption" color="textMuted">
              {t.startsOn(when(next.step.startDate))}
            </AppText>
          </View>
        )
      ) : null}
      {current ? (
        <View>
          <AppText variant="caption" color="textMuted">
            {t.current}
          </AppText>
          <AppText>{phaseTitle({ name: current.program.name, kind: current.step?.phaseKind ?? current.program.type })}</AppText>
          <AppText variant="caption" color="textMuted">
            {current.endDate === null
              ? t.open
              : current.daysLeft === 1
                ? t.endsToday
                : t.endsIn(formatDays(current.daysLeft ?? 0), when(current.endDate))}
          </AppText>
        </View>
      ) : null}
      {upcoming.length > 1 ? (
        <View style={styles.list}>
          <AppText variant="caption" color="textMuted">
            {t.after}
          </AppText>
          {upcoming.slice(1).map((step) => (
            <AppText key={`${step.phase.id}-${step.kind}`} variant="caption">
              {t.line(phaseTitle({ name: stepName(step), kind: step.phaseKind }), when(step.startDate), step.endDate === null ? null : when(step.endDate))}
            </AppText>
          ))}
        </View>
      ) : null}
      <Button label={t.edit} icon="calendar-edit" variant="secondary" onPress={() => router.push('/phases')} />
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
});
