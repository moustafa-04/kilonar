import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addDays, today } from '@/core/dates';
import { formatDays, formatInteger, listText } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { readNutritionRecords } from '../healthconnect/client';
import { type NutritionRecordsSummary, summarizeNutritionRecords } from '../logic/nutrition-records';
import { healthText } from '../strings';

const t = healthText.healthConnect.check;
const CHECK_DAYS = 3;

/** Health Connect screen: what the food app actually shares, record by record, read on demand. */
export function NutritionRecordsCheck() {
  const [summary, setSummary] = useState<NutritionRecordsSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const date = today();
      setSummary(summarizeNutritionRecords(await readNutritionRecords(addDays(date, -(CHECK_DAYS - 1)), date)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t.title} icon="food-apple-outline">
      <AppText variant="caption" color="textMuted">
        {t.what(formatDays(CHECK_DAYS))}
      </AppText>
      <Button label={busy ? t.running : t.run} icon="magnify" disabled={busy} onPress={() => void run()} />
      {error ? <AppText color="danger">{error}</AppText> : null}
      {summary ? <Result summary={summary} /> : null}
    </Card>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <AppText variant="label">{label}</AppText>
      <AppText color="textMuted">{value}</AppText>
    </View>
  );
}

function Result({ summary: s }: { summary: NutritionRecordsSummary }) {
  if (s.detail === 'none') return <AppText color="warning">{t.detail.none}</AppText>;
  const filled = (key: string) => s.nutrients.find((n) => n.key === key)?.records ?? 0;
  const vitamins = s.nutrients.filter((n) => n.key.startsWith('vitamin'));
  const meals = (Object.keys(s.meals) as (keyof typeof s.meals)[]).filter((m) => s.meals[m] > 0);

  return (
    <View style={styles.result}>
      <AppText color={s.detail === 'perFood' ? 'success' : 'warning'}>{t.detail[s.detail]}</AppText>
      <Line label={t.records} value={t.recordsValue(formatInteger(s.records), formatDays(s.days))} />
      <Line label={t.apps} value={listText(s.apps.map((a) => `${a.origin} (${formatInteger(a.records)})`))} />
      <Line
        label={t.names}
        value={s.named === 0 ? t.noNames : `${t.namedOf(formatInteger(s.named), formatInteger(s.records))}: ${listText(s.names)}`}
      />
      <Line label={t.meals} value={listText(meals.map((m) => t.nutrient(t.mealNames[m], formatInteger(s.meals[m]))))} />
      <Line label={t.sodium} value={t.filledIn(formatInteger(filled('sodium')), formatInteger(s.records))} />
      <Line
        label={t.vitamins}
        value={vitamins.length === 0 ? t.none : listText(vitamins.map((v) => t.nutrient(t.nutrientNames[v.key] ?? v.key, formatInteger(v.records))))}
      />
      <Line
        label={t.allNutrients}
        value={listText(s.nutrients.map((n) => t.nutrient(t.nutrientNames[n.key] ?? n.key, formatInteger(n.records))))}
      />
      <AppText variant="caption" color="textMuted">
        {t.readOnly}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  result: { gap: spacing.sm },
  line: { gap: 2 },
});
