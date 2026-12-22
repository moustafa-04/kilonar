import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { IsoDate } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatNumber, parseDecimal } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { NumberField } from '@/core/ui/number-field';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { syncIfConnected } from '../healthconnect/auto-sync';
import { clearManualNutrition, type DayNutritionEntry, isValidKcal, saveManualNutrition } from '../repo/nutrition-repo';
import { healthSettings } from '../settings';
import { healthText } from '../strings';

const t = healthText.nutrition;

/** The day's food as one total: what another app or a label says, or a correction of what Health Connect brought. */
export function DayTotalForm({
  date,
  initial,
  onDone,
  onMeals,
}: {
  date: IsoDate;
  initial: DayNutritionEntry | null;
  onDone: () => void;
  /** Meal by meal instead; null when the food comes from an app. */
  onMeals: (() => void) | null;
}) {
  const db = useDb();
  const { data: settings } = useDbQuery([SETTINGS_TABLE], (d) => healthSettings.load(d));
  const text = (value: number | null | undefined) => (value == null ? '' : formatNumber(value, 0));
  const [kcal, setKcal] = useState(text(initial?.kcal));
  const [protein, setProtein] = useState(text(initial?.proteinG));
  const [carbs, setCarbs] = useState(text(initial?.carbsG));
  const [fat, setFat] = useState(text(initial?.fatG));
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const kcalValue = parseDecimal(kcal);
    if (kcalValue === null || !isValidKcal(kcalValue)) {
      setError(t.kcalRequired);
      return;
    }
    await saveManualNutrition(db, date, {
      kcal: kcalValue,
      proteinG: parseDecimal(protein),
      carbsG: parseDecimal(carbs),
      fatG: parseDecimal(fat),
    });
    onDone();
  };

  const backToSync = async () => {
    await clearManualNutrition(db, date);
    syncIfConnected(db).catch((e: unknown) => console.warn('Health Connect sync failed', e));
    onDone();
  };

  return (
    <>
      {initial?.source ? (
        <AppText variant="caption" color="textMuted">
          {t.sources[initial.source]}
        </AppText>
      ) : null}
      <NumberField label={t.dayTotal} unit={t.kcal} value={kcal} onChange={setKcal} />
      <View style={styles.row}>
        <NumberField label={t.protein} unit={t.grams} value={protein} onChange={setProtein} />
        <NumberField label={t.carbs} unit={t.grams} value={carbs} onChange={setCarbs} />
        <NumberField label={t.fat} unit={t.grams} value={fat} onChange={setFat} />
      </View>
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
      <Button label={t.save} icon="check" onPress={() => void save()} />
      {onMeals ? <Button label={initial ? t.mealOnTop : t.byMeals} icon="food-apple-outline" variant="secondary" onPress={onMeals} /> : null}
      {initial?.source === 'manual' && settings?.hcLastSyncAt ? (
        <Button label={t.backToSync} icon="sync" variant="secondary" onPress={() => void backToSync()} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
});
