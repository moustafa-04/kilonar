import { StyleSheet, View } from 'react-native';

import { daysBetween, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDayLong, formatDays, formatDecimal, formatNumber } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { Pill, type PillTone } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { loadFluctuation } from '../fluctuation-overview';
import type { Confidence, FluctuationCause } from '../logic/fluctuation';
import { healthText } from '../strings';
import { DAILY_LOG } from '../tables';

const t = healthText.fluctuation;
const TONES: Record<Confidence, PillTone> = { high: 'warning', medium: 'neutral', low: 'neutral' };

function causeText(cause: FluctuationCause, direction: 'up' | 'down'): string {
  const kg = cause.explainsKg === null ? null : formatDecimal(cause.explainsKg, 1, 1);
  return t.causes[cause.kind](direction, kg);
}

/** Today, only while the scale is off its line: what it may be, and what it does not mean. */
export function FluctuationCard() {
  const date = today();
  const { data } = useDbQuery([DAILY_LOG, SETTINGS_TABLE], (db) => loadFluctuation(db, date), date);
  if (!data || (!data.episode && !data.sodiumRise)) return null;

  const { episode, causes, week, guardOn, sodiumRise } = data;
  const grams = (mg: number) => formatDecimal(mg / 1000, 1, 1);
  const salt = sodiumRise
    ? t.sodiumRise(
        formatDecimal(sodiumRise.riseKg, 1, 1),
        formatDayLong(sodiumRise.date),
        grams(sodiumRise.mg),
        sodiumRise.usualMg === null ? null : grams(sodiumRise.usualMg),
        formatDecimal(sodiumRise.waterKg, 1, 1),
        sodiumRise.waterKg >= sodiumRise.riseKg * 0.5,
      )
    : null;
  if (!episode) {
    return (
      <Card title={t.riseTitle} icon="shaker-outline" accent="weight" right={<Pill label={t.unconfirmed} tone="neutral" />}>
        <AppText>{salt}</AppText>
        <AppText variant="caption" color="textMuted">
          {t.notFat}
        </AppText>
      </Card>
    );
  }

  const days = daysBetween(episode.from, episode.to) + 1;
  return (
    <Card title={t.title} icon="waves" accent="weight" note={t.confidenceBasis} right={<Pill label={t.unconfirmed} tone="neutral" />}>
      <AppText>{t.headline(episode.direction, formatDecimal(episode.peakKg, 1, 1), formatDays(days))}</AppText>
      {salt && episode.direction === 'up' ? <AppText color="warning">{salt}</AppText> : null}
      {causes.map((cause) => (
        <View key={cause.kind} style={styles.cause}>
          <View style={styles.flex}>
            <AppText variant="label">{t.causeNames[cause.kind]}</AppText>
            <AppText variant="caption" color="textMuted">
              {causeText(cause, episode.direction)}
            </AppText>
          </View>
          <Pill label={t.confidence[cause.confidence]} tone={TONES[cause.confidence]} />
        </View>
      ))}
      {week ? (
        <AppText variant="caption" color="textMuted">
          {t.week(formatNumber(week.averageKg, 1), formatNumber(week.expectedKg, 1))}
        </AppText>
      ) : null}
      <AppText variant="caption" color="textMuted">
        {guardOn ? t.guardOn : t.guardOff}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  cause: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
});
