import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { addDays, daysBetween, monthOf, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatDecimal, formatShortDate, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { LineChart } from '@/core/ui/charts/line-chart';
import { ChipGroup } from '@/core/ui/chip-group';
import { Fold } from '@/core/ui/fold';
import { LongList } from '@/core/ui/long-list';
import { Page } from '@/core/ui/page';
import { Pill } from '@/core/ui/pill';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { LevelBar } from '../components/level-bar';
import { levelDetail, levelName } from '../components/levels-card';
import { formatE1rm, formatSets, formatTopSet, STATUS_TONES, variantLabel } from '../format';
import { type ExerciseDetail, loadExerciseDetail, type SeriesSummary } from '../gym-overview';
import { LEVELS, strengthLevelUrl } from '../logic/standards';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.detail;
const STILL_TRAINED_DAYS = 28;

/** One exercise: its e1RM over time, one kind of workout at a time against the others, the level, recent sessions. */
export function ExerciseScreen({ name }: { name: string }) {
  const { colors } = useTheme();
  const date = today();
  const [chosen, setChosen] = useState<string | null>(null);
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS, SETTINGS_TABLE], (db) => loadExerciseDetail(db, name, date), `${name}|${date}`);
  if (!data) return null;

  const latestFirst = [...data.series].sort((p, q) => (p.latest.date > q.latest.date ? -1 : 1));
  const picked = latestFirst.find((s) => s.variant === chosen) ?? mainSeries(latestFirst);
  return (
    <Page>
      {picked ? (
        <Card title={t.chart} icon="chart-line" note={t.method} right={<AppText variant="caption" color="textMuted">{gymText.muscles[data.muscle]}</AppText>}>
          {latestFirst.length > 1 ? (
            <ChipGroup options={latestFirst.map((s) => ({ value: s.variant, label: variantLabel(s.variant) }))} value={picked.variant} onChange={setChosen} />
          ) : null}
          <SeriesChart series={data.series} picked={picked} />
          {latestFirst.length > 1 ? (
            <View style={styles.legend}>
              <LegendItem color={colors.primary} label={variantLabel(picked.variant)} />
              <LegendItem color={colors.steel} label={t.others} />
            </View>
          ) : null}
          <View style={styles.row}>
            <Stat
              label={t.best}
              value={picked.best ? `${formatE1rm(picked.best.e1rm)} ${gymText.kg}` : '—'}
              detail={picked.best ? listText([formatTopSet(picked.best.weightKg, picked.best.reps), formatShortDate(picked.best.date)]) : undefined}
            />
            <Stat label={t.lastSession} value={formatShortDate(picked.latest.date)} detail={t.sessions(picked.sessions.length)} />
          </View>
          <View style={styles.status}>
            <Pill label={gymText.status[picked.check.status]} tone={STATUS_TONES[picked.check.status]} />
            {picked.check.daysSincePr !== null && picked.check.status === 'plateau' ? (
              <AppText color="warning" style={styles.flex}>
                {gymText.plateaus.since(formatDays(picked.check.daysSincePr))}
              </AppText>
            ) : null}
          </View>
        </Card>
      ) : null}

      {data.level ? <LevelCard level={data.level} /> : null}

      <Card title={t.recent} icon="history">
        <LongList items={data.recent} limit={5}>
          {(session) => (
            <View key={`${session.variant}|${session.date}`} style={styles.session}>
              <View style={styles.sessionHeader}>
                <AppText variant="label" style={styles.flex}>
                  {listText([formatShortDate(session.date), session.variant])}
                </AppText>
                {session.bestE1rm !== null ? <AppText variant="cardTitle">{formatE1rm(session.bestE1rm)}</AppText> : null}
              </View>
              <AppText color="textMuted">{formatSets(session.setsText)}</AppText>
            </View>
          )}
        </LongList>
      </Card>
    </Page>
  );
}

/** What to show first: of the workouts still done, the one with the most sessions behind it. */
function mainSeries(latestFirst: readonly SeriesSummary[]): SeriesSummary | undefined {
  const newest = latestFirst[0];
  return latestFirst
    .filter((s) => newest && daysBetween(s.latest.date, newest.latest.date) <= STILL_TRAINED_DAYS)
    .reduce<SeriesSummary | undefined>((best, s) => (best && best.sessions.length >= s.sessions.length ? best : s), undefined);
}

/** The picked workout in the tab's color, the others in steel behind it: often different machines, there to compare the slope. */
function SeriesChart({ series, picked }: { series: readonly SeriesSummary[]; picked: SeriesSummary }) {
  const { colors } = useTheme();
  const first = series.flatMap((s) => s.sessions.map((x) => x.date)).sort()[0];
  const line = (s: SeriesSummary) => s.sessions.flatMap((x) => (first && x.bestE1rm !== null ? [{ x: daysBetween(first, x.date), y: x.bestE1rm }] : []));
  if (!first || series.every((s) => line(s).length === 0)) return null;
  const others = series.filter((s) => s !== picked).map((s) => ({ points: line(s), color: colors.steel, width: 1.5 }));
  return (
    <LineChart
      lines={[...others, { points: line(picked), color: colors.primary, width: 2.5 }]}
      dots={{ points: line(picked), color: colors.primary }}
      formatX={(value) => {
        const { day, month } = monthOf(addDays(first, value));
        return `${day}/${month}`;
      }}
      formatY={(value) => formatE1rm(value)}
    />
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </View>
  );
}

/** The level for the body weight and what the next one takes; behind a tap, where each level starts and a link to compare. */
function LevelCard({ level }: { level: NonNullable<ExerciseDetail['level']> }) {
  const lt = gymText.levels;
  const current = level.result.level;
  return (
    <Card
      title={lt.title}
      icon="podium"
      accent="primary"
      right={
        <AppText variant="label" color={current ? 'primary' : 'textMuted'}>
          {levelName(current)}
        </AppText>
      }>
      <LevelBar score={level.result.score} />
      <AppText color="textMuted">{levelDetail(level)}</AppText>
      {level.result.next ? (
        <AppText>
          {lt.next(formatE1rm(level.result.next.kg - level.comparableE1rm), lt.names[level.result.next.level])}
          {level.standard.perHand ? ` (${lt.perHand})` : ''}
        </AppText>
      ) : (
        <AppText color="primary">{lt.top}</AppText>
      )}
      <Fold label={lt.compare}>
        <AppText variant="caption" color="textMuted">
          {level.standard.perHand ? lt.thresholdsPerHand : lt.threshold}
        </AppText>
        {LEVELS.map((l, i) => (
          <View key={l} style={styles.levelRow}>
            <AppText style={styles.flex} color={l === current ? 'primary' : 'text'}>
              {lt.names[l]}
            </AppText>
            <AppText variant="label" color={l === current ? 'primary' : 'textMuted'}>
              {formatE1rm(level.result.thresholds[i] ?? 0)} {gymText.kg}
            </AppText>
          </View>
        ))}
        <AppText variant="caption" color="textMuted">
          {level.recent ? lt.hint(formatDecimal(level.bodyWeightKg, 1, 1)) : lt.allTime(formatShortDate(level.date))}
        </AppText>
        <StrengthLevelLink level={level} />
      </Fold>
    </Card>
  );
}

/** A link to the exercise's community standards, with exactly what to type there. */
function StrengthLevelLink({ level }: { level: NonNullable<ExerciseDetail['level']> }) {
  const url = strengthLevelUrl(level.exercise);
  const st = gymText.levels.strengthLevel;
  if (!url) return null;
  const top = level.top;
  const perHandWeight = top ? (level.pairTotal ? top.weightKg / 2 : top.weightKg) : null;
  return (
    <>
      <AppText variant="label">{st.title}</AppText>
      <AppText variant="caption" color="textMuted">
        {st.body}
      </AppText>
      {top && perHandWeight !== null ? (
        <AppText>
          {st.enter(
            formatDecimal(level.bodyWeightKg, 0, 1),
            `${formatTopSet(perHandWeight, top.reps)}${level.standard.perHand ? ` ${gymText.levels.perHand}` : ''}`,
          )}
        </AppText>
      ) : null}
      <Button label={st.open} icon="open-in-new" variant="secondary" onPress={() => void Linking.openURL(url)} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  levelRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  row: { flexDirection: 'row', gap: spacing.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  swatch: { width: 14, height: 4, borderRadius: 2 },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  session: { gap: 2, paddingVertical: spacing.xs + 2 },
  sessionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
