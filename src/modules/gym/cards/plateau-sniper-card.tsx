import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatNumber, formatShortDate, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { LongList } from '@/core/ui/long-list';
import { Pill, type PillTone } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { formatE1rm, formatTopSet, openExercise } from '../format';
import { type PlateauKind, plateauWhy } from '../logic/plateau-sniper';
import { type DiagnosedPlateau, loadPlateauSniper } from '../plateau-sniper-overview';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.sniper;
const TONES: Record<PlateauKind, PillTone> = { fuel: 'warning', training: 'danger', unknown: 'neutral' };

/** Strength section: exercises stalled for 3 sessions or more, and whether the food and sleep or the training is why. */
export function PlateauSniperCard() {
  const { colors } = useTheme();
  const date = today();
  // Settings change on every import and every check-in.
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS, SETTINGS_TABLE], (db) => loadPlateauSniper(db, date), date);
  if (!data) return null;

  return (
    <Card title={t.title} icon="crosshairs-gps" note={t.method}>
      {data.checked === 0 ? (
        <AppText color="textMuted">{t.noMain}</AppText>
      ) : data.plateaus.length === 0 ? (
        <AppText color="success">{t.allMoving(data.checked)}</AppText>
      ) : (
        <LongList items={data.plateaus} limit={2}>
          {(p, i) => (
            <View
              key={`${p.plateau.exercise}|${p.plateau.variant}`}
              style={i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }}>
              <PlateauRow item={p} />
            </View>
          )}
        </LongList>
      )}
    </Card>
  );
}

function PlateauRow({ item }: { item: DiagnosedPlateau }) {
  const { colors } = useTheme();
  const { plateau: p, diagnosis: d, check } = item;
  const advice =
    d.kind === 'fuel'
      ? t.fuelAdvice(
          d.reasons.map((r) =>
            r === 'kcal'
              ? t.reasons.kcal(formatNumber((check?.kcalRatio ?? 0) * 100, 0))
              : r === 'protein'
                ? t.reasons.protein(formatNumber(check?.proteinGPerKg ?? 0, 1))
                : t.reasons.recovery(check?.strainedDays ?? 0, check?.judgedDays ?? 0),
          ),
        )
      : d.kind === 'training' && d.fix
        ? t.fixes[d.fix](p.top ? formatTopSet(p.top.weightKg, p.top.reps) : '')
        : t.unknownAdvice;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(openExercise(p.exercise))}
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.surfaceMuted }]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="cardTitle" numberOfLines={2}>
            {exerciseLabel(p.exercise)}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {listText([p.variant, t.stalled(p.stalled, formatShortDate(p.from))])}
          </AppText>
        </View>
        <Pill label={t.kinds[d.kind === 'fuel' ? (plateauWhy(d) ?? 'both') : d.kind]} tone={TONES[d.kind]} />
      </View>
      <AppText>{advice}</AppText>
      <AppText variant="caption" color="textMuted">
        {listText([
          t.numbers(formatE1rm(p.lastE1rm), formatE1rm(p.bestE1rm)),
          d.kind === 'training' && check?.compliance != null && t.compliance(formatNumber(check.compliance * 100, 0)),
        ])}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  item: { paddingVertical: spacing.sm, gap: spacing.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
