import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatInteger, formatShortDate, formatSigned } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { LongList } from '@/core/ui/long-list';
import { Pill } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { variantLabel } from '../format';
import { variantOf } from '../logic/strength';
import { loadProgression, type WorkoutReview } from '../progression-overview';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.review;
/** Strength changes smaller than this (%) aren't worth a line. */
const NOTABLE_PCT = 2;
const SHOWN_CHANGES = 3;

const pct = (share: number) => formatInteger(Math.round(share * 100));

/** Log section: last week's workouts, each exercise against its previous time, and the workout against the last of its kind. */
export function TrainingReviewCard() {
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS], (db) => loadProgression(db, date), date);
  if (!data || data.recent.length === 0) return null;

  return (
    <Card title={t.title} icon="clipboard-check-outline" note={t.hint}>
      <LongList items={data.recent} limit={2}>
        {(w, i) => (
          <View key={w.workoutStart} style={i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }}>
            <WorkoutBlock review={w} />
          </View>
        )}
      </LongList>
    </Card>
  );
}

function WorkoutBlock({ review }: { review: WorkoutReview }) {
  const short = review.exercises.filter((e) => e.short && e.adherence);
  const changes = review.exercises
    .flatMap((e) => (e.change?.e1rmPct != null && Math.abs(e.change.e1rmPct) >= NOTABLE_PCT ? [{ exercise: e.session.exercise, pct: e.change.e1rmPct }] : []))
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, SHOWN_CHANGES);
  const completion = review.completion;

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <AppText variant="cardTitle" style={styles.flex}>
          {t.workout(variantLabel(variantOf(review.title)), formatShortDate(review.date))}
        </AppText>
        {completion !== null ? (
          <Pill label={t.completion(pct(completion))} tone={completion >= 0.95 ? 'success' : completion >= 0.8 ? 'neutral' : 'warning'} />
        ) : null}
      </View>

      {completion !== null && short.length === 0 ? (
        <AppText variant="caption" color="textMuted">
          {t.allDone}
        </AppText>
      ) : null}
      {short.map((e) => (
        <View key={e.session.exercise} style={styles.line}>
          <AppText variant="caption" style={styles.flex}>
            {exerciseLabel(e.session.exercise)}
          </AppText>
          <AppText variant="caption" color="warning">
            {e.adherence && e.adherence.missedSets > 0
              ? t.missedSets(
                  formatInteger(e.adherence.targetSets - e.adherence.missedSets),
                  formatInteger(e.adherence.targetSets),
                )
              : t.belowPlan(pct(e.adherence?.completion ?? 0))}
          </AppText>
        </View>
      ))}

      {review.previousDate ? (
        <>
          <AppText variant="caption" color="textMuted">
            {t.versus(formatShortDate(review.previousDate))}
          </AppText>
          {changes.map((c) => (
            <View key={c.exercise} style={styles.line}>
              <AppText variant="caption" style={styles.flex}>
                {exerciseLabel(c.exercise)}
              </AppText>
              <AppText variant="caption" color={c.pct > 0 ? 'success' : 'danger'}>
                {t.strength(formatSigned(c.pct, 1))}
              </AppText>
            </View>
          ))}
        </>
      ) : (
        <AppText variant="caption" color="textMuted">
          {t.firstOfKind}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: spacing.xs, paddingVertical: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
});
