import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatInteger, formatShortDate, formatSigned, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { Pill, type PillTone } from '@/core/ui/pill';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { recalculateCheckIn } from '../checkin';
import { loadEnergyOverview } from '../energy-overview';
import { formatKg } from '../format';
import type { TdeeConfidence } from '../logic/tdee';
import { healthText } from '../strings';
import { DAILY_LOG, PROGRAMS, WEEKLY_CHECKINS } from '../tables';
import { targetNoteText } from '../target-note-text';

const t = healthText.energy;
const kcal = healthText.nutrition.kcal;
const MIN_LOGGED_DAYS = 14;
const signedKcal = (value: number) => formatSigned(Math.round(value / 10) * 10);

const CONFIDENCE_TONES: Record<TdeeConfidence, PillTone> = {
  high: 'success',
  medium: 'neutral',
  insufficient: 'warning',
};

/** Body: adaptive TDEE, this week's calorie target and where the program is heading. */
export function EnergyCard() {
  const db = useDb();
  const date = today();
  const { data } = useDbQuery(
    [DAILY_LOG, PROGRAMS, SETTINGS_TABLE, WEEKLY_CHECKINS],
    (d) => loadEnergyOverview(d, date),
    date,
  );
  const [busy, setBusy] = useState(false);
  if (!data) return null;

  const { estimate, checkIn } = data;
  // The number this week's plan is built on, so it matches the breakdown below; before the first plan, the live estimate.
  const tdee = checkIn?.tdee ?? estimate?.tdee ?? null;
  const change =
    checkIn?.kcalTarget != null && checkIn.previousTarget != null ? checkIn.kcalTarget - checkIn.previousTarget : null;

  const recalculate = async () => {
    setBusy(true);
    try {
      await recalculateCheckIn(db, date);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={t.title}
      icon="fire"
      right={
        checkIn?.tdeeSource ? (
          <Pill label={t.sources[checkIn.tdeeSource]} tone="neutral" />
        ) : estimate?.tdee != null ? (
          <Pill label={t.confidence[estimate.confidence]} tone={CONFIDENCE_TONES[estimate.confidence]} />
        ) : null
      }>
      {tdee != null ? (
        <View style={styles.row}>
          <Stat label={t.tdee} value={`${formatInteger(tdee)} ${kcal}`} />
          <Stat
            label={t.target}
            value={data.target === null ? '—' : `${formatInteger(data.target)} ${kcal}`}
            detail={change !== null ? t.changeFromLast(formatSigned(change)) : undefined}
          />
        </View>
      ) : (
        <AppText color="textMuted">{t.insufficient(estimate?.loggedDays ?? 0, MIN_LOGGED_DAYS)}</AppText>
      )}
      {data.target === null ? <AppText color="textMuted">{t.noTarget}</AppText> : null}
      {estimate && estimate.missingDates.length > 0 ? (
        <AppText variant="caption" color="warning">
          {t.missing(listText(estimate.missingDates.map(formatShortDate)))}
        </AppText>
      ) : null}
      {estimate && estimate.incompleteDates.length > 0 ? (
        <AppText variant="caption" color="warning">
          {t.incomplete(listText(estimate.incompleteDates.map(formatShortDate)))}
        </AppText>
      ) : null}

      <Fold label={t.whyTitle}>
        {estimate?.avgKcal != null ? (
          <AppText variant="caption" color="textMuted">
            {t.basis(formatInteger(estimate.avgKcal), formatSigned(estimate.trendChangeKg, 2), formatDays(estimate.windowDays))}
          </AppText>
        ) : null}
      {checkIn?.tdee != null && checkIn.surplusKcal != null ? (
        <AppText variant="caption" color="textMuted">
          {t.breakdown(formatInteger(checkIn.tdee), signedKcal(checkIn.surplusKcal))}
          {checkIn.tdeeSource ? ` (${t.sources[checkIn.tdeeSource]})` : ''}
        </AppText>
      ) : null}
      {checkIn && checkIn.notes.length > 0 ? (
        <View style={styles.notes}>
          {checkIn.notes.map((note, i) => (
            <AppText
              key={`${note.kind}${i}`}
              variant="caption"
              color={note.kind === 'waist' || note.kind === 'waistUnconfirmed' || note.kind === 'held' ? 'warning' : 'textMuted'}>
              {targetNoteText(note)}
            </AppText>
          ))}
        </View>
      ) : null}

      {data.projectionEnd ? (
        <AppText variant="caption" color="textMuted">
          {t.projectionEnd(formatShortDate(data.projectionEnd.date), formatKg(Math.round(data.projectionEnd.weightKg * 10) / 10))}
        </AppText>
      ) : null}
      {data.goal?.weeks != null ? (
        <AppText variant="caption" color="textMuted">
          {t.goalIn(formatKg(data.goal.weightKg), Math.ceil(data.goal.weeks))}
        </AppText>
      ) : null}

      <Button label={t.recalculate} icon="refresh" variant="secondary" disabled={busy} onPress={() => void recalculate()} />
      </Fold>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  notes: { gap: spacing.sm },
});
