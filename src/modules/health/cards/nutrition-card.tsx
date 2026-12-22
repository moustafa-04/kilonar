import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatNumber } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { logHref } from '@/core/today/sections';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ProgressBar } from '@/core/ui/progress-bar';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing } from '@/core/ui/theme';

import { type Range, type RangeStatus, rangeStatus } from '../logic/macros';
import { loadNutritionView } from '../nutrition-view';
import { healthText } from '../strings';
import { DAILY_LOG, WEEKLY_CHECKINS } from '../tables';

const t = healthText.nutrition;
const STATUS_COLORS: Record<RangeStatus, ColorName> = { below: 'textMuted', within: 'success', above: 'warning' };

/** Food tab, under the day's calories: protein, carbs and fat against their ranges, from Health Connect or by hand. */
export function NutritionCard() {
  const date = today();
  const { data: view, loading } = useDbQuery([DAILY_LOG, WEEKLY_CHECKINS, SETTINGS_TABLE], (d) => loadNutritionView(d, date), date);
  if (loading || !view) return null;
  const { entry, ranges } = view;

  return (
    <Card title={t.macros} icon="food-apple-outline" accent="energy" note={entry?.source ? t.sources[entry.source] : null}>
      {entry ? (
        <>
          <Macro label={t.protein} value={entry.proteinG} range={ranges?.proteinG} />
          <Macro label={t.carbs} value={entry.carbsG} range={ranges?.carbsG} />
          <Macro label={t.fat} value={entry.fatG} range={ranges?.fatG} />
        </>
      ) : (
        <AppText color="textMuted">{t.empty}</AppText>
      )}
      <Button label={t.manualEntry} icon="pencil" variant="secondary" onPress={() => router.push(logHref('health.food'))} />
    </Card>
  );
}

/** One macro on a line: how far into its range, and the range itself. */
function Macro({ label, value, range }: { label: string; value: number | null; range: Range | undefined }) {
  const status = range && value !== null ? rangeStatus(value, range) : null;
  return (
    <View style={styles.macro}>
      <View style={styles.line}>
        <AppText style={styles.flex}>{label}</AppText>
        <AppText variant="cardTitle">{value === null ? '—' : `${formatNumber(value, 0)} ${t.grams}`}</AppText>
        {range ? (
          <AppText variant="caption" color={status ? STATUS_COLORS[status] : 'textMuted'} style={styles.range}>
            {healthText.nutritionTargets.range(formatNumber(range.min, 0), formatNumber(range.max, 0))}
          </AppText>
        ) : null}
      </View>
      {range ? <ProgressBar value={value ?? 0} max={range.min} color={status === 'above' ? 'warning' : status === 'within' ? 'success' : 'energy'} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  macro: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  range: { minWidth: 104 },
});
