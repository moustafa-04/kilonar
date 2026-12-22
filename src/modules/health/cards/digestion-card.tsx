import { router } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { type IsoDate, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatDecimal, formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { logHref } from '@/core/today/sections';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { DateStepper } from '@/core/ui/date-stepper';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { SuspectsEntry } from '../components/suspects-entry';
import { type DigestionOverview, loadBathroom, loadDigestion } from '../digestion-overview';
import { loadDigestionReport } from '../digestion-report';
import { DIGESTION_RULES } from '../logic/digestion';
import { healthText } from '../strings';
import { DAILY_LOG, DIGESTION_LOG, DIGESTION_SUPPLEMENTS, FOOD_ENTRIES, MEASUREMENTS, UNRELIABLE_DAYS } from '../tables';

const t = healthText.digestion;
const score = (value: number) => formatDecimal(value, 1, 1);

/** Digestion section, first: the last 30 days in three numbers, and the same as a text for the doctor. */
export function DigestionSummaryCard() {
  const b = healthText.bathroom;
  const db = useDb();
  const now = today();
  const [nothing, setNothing] = useState(false);
  const { data } = useDbQuery(
    [DIGESTION_LOG, DIGESTION_SUPPLEMENTS, UNRELIABLE_DAYS, MEASUREMENTS, DAILY_LOG],
    (d) => loadBathroom(d, now, now),
    now,
  );
  if (!data) return null;
  const { stats } = data;

  const share = async () => {
    const message = await loadDigestionReport(db, now);
    setNothing(message === null);
    if (message !== null) await Share.share({ message, title: healthText.digestionReport.title });
  };

  return (
    <Card title={b.window} icon="stomach" accent="digestion">
      {stats.answered > 0 || stats.bloatDays > 0 ? (
        <View style={styles.stats}>
          <Stat
            label={b.week}
            value={stats.week.answered === 0 ? '—' : b.weekValue(stats.week.visits, stats.week.answered)}
            detail={b.weekDetail}
          />
          <Stat label={b.gap} value={stats.longestGap ? formatDays(stats.longestGap.days) : b.noGap} />
          <Stat label={b.bloatAvg} value={stats.bloatAvg === null ? '—' : formatDecimal(stats.bloatAvg, 1, 1)} detail={b.outOf} />
        </View>
      ) : (
        <AppText color="textMuted">{b.shareEmpty}</AppText>
      )}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button label={b.log} icon="plus" onPress={() => router.push(logHref('health.digestion'))} />
        </View>
        <View style={styles.flex}>
          <Button label={b.share} icon="share-variant-outline" variant="secondary" onPress={() => void share()} />
        </View>
      </View>
      {nothing && stats.answered + stats.bloatDays > 0 ? (
        <AppText variant="caption" color="textMuted">
          {b.shareEmpty}
        </AppText>
      ) : null}
    </Card>
  );
}

/** Digestion section: the suspect foods and supplements of a day, and what goes with bloating after two weeks of them. */
export function DigestionCard() {
  const [date, setDate] = useState<IsoDate>(today());
  const { data } = useDbQuery(
    [DIGESTION_LOG, DIGESTION_SUPPLEMENTS, FOOD_ENTRIES, SETTINGS_TABLE],
    (d) => loadDigestion(d, date),
    date,
  );
  // Only the chosen day's entry, never another day's while it loads.
  if (data?.date !== date) return null;

  return (
    <>
      <Card title={t.title} icon="food-variant" accent="energy" right={<DateStepper date={date} onChange={setDate} compact />}>
        <SuspectsEntry data={data} />
      </Card>
      <Insights data={data} />
    </>
  );
}

function Insights({ data }: { data: DigestionOverview }) {
  const { tags, foods, trials } = data;
  return (
    <>
      <Card title={t.tagsTitle} icon="magnify" accent="digestion" note={tags.ready ? t.tagsNote : t.where}>
        {!tags.ready ? (
          <AppText color="textMuted">{t.needMore(formatDays(tags.scoredDays), formatDays(DIGESTION_RULES.readyDays - tags.scoredDays))}</AppText>
        ) : tags.effects.length === 0 ? (
          <AppText color="textMuted">{t.noTags}</AppText>
        ) : (
          tags.effects.map((e) => (
            <AppText key={e.tag} color={e.diff >= DIGESTION_RULES.trialGap ? 'warning' : 'text'}>
              {t.tagLine(t.tagNames[e.tag], score(e.withAvg), score(e.withoutAvg), formatSigned(e.diff, 1), formatDays(e.withDays))}
            </AppText>
          ))
        )}
      </Card>
      {foods.length > 0 ? (
        <Card title={t.foodsTitle} icon="food-apple-outline" accent="energy" note={t.foodsNote}>
          {foods.map((f) => (
            <AppText key={f.name}>{t.foodLine(f.name, score(f.withAvg), score(f.withoutAvg), formatDays(f.withDays))}</AppText>
          ))}
        </Card>
      ) : null}
      {trials.map((trial) => (
        <Card key={trial.name} title={t.trialTitle(trial.name)} icon="pill" accent="digestion">
          {trial.verdict === 'waiting' ? (
            <AppText color="textMuted">{t.trialWaiting(formatDays(trial.beforeDays), formatDays(trial.afterDays))}</AppText>
          ) : (
            <>
              <AppText>{t.trialNumbers(formatShortDate(trial.since), score(trial.beforeAvg ?? 0), score(trial.afterAvg ?? 0))}</AppText>
              <AppText color={trial.verdict === 'helps' ? 'success' : trial.verdict === 'worse' ? 'warning' : 'textMuted'}>
                {t.trialVerdicts[trial.verdict]}
              </AppText>
            </>
          )}
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stats: { flexDirection: 'row', gap: spacing.md },
  buttons: { flexDirection: 'row', gap: spacing.sm },
});
