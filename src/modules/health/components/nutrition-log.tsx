import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addDays, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatInteger } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { ProgressBar } from '@/core/ui/progress-bar';
import { Segmented } from '@/core/ui/segmented';
import { SwitchRow } from '@/core/ui/switch-row';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { type FoodDay, loadFoodDay } from '../food-day';
import { setFoodIncomplete } from '../repo/nutrition-repo';
import { healthText } from '../strings';
import { DAILY_LOG, FOOD_ENTRIES, WEEKLY_CHECKINS } from '../tables';

import { DayTotalForm } from './day-total-form';
import { MealForm } from './meal-form';

const t = healthText.nutrition;

/** How many days back food can still be added: today, yesterday, the day before. */
type DaysAgo = '0' | '1' | '2';

/**
 * The logging sheet: the day's food, meal by meal or as one total. Forgotten
 * something yesterday? The day can be picked, since a day with food missing
 * would teach the app a burn that isn't there.
 */
export function NutritionLog({ onDone }: { onDone: () => void }) {
  const [daysAgo, setDaysAgo] = useState<DaysAgo>('0');
  const date = addDays(today(), -Number(daysAgo));
  const { data } = useDbQuery([DAILY_LOG, FOOD_ENTRIES, WEEKLY_CHECKINS, SETTINGS_TABLE], (db) => loadFoodDay(db, date), date);
  return (
    <>
      <Segmented
        options={(['0', '1', '2'] as const).map((d) => ({ value: d, label: healthText.weight.days[d] }))}
        value={daysAgo}
        onChange={setDaysAgo}
      />
      {/* Never another day's food while the picked one loads. */}
      {data?.date === date ? <Day key={date} day={data} onDone={onDone} /> : null}
    </>
  );
}

function Day({ day, onDone }: { day: FoodDay; onDone: () => void }) {
  const db = useDb();
  const [asTotal, setAsTotal] = useState(false);
  const { date, entry, meals } = day;
  // A total stays a total until a meal is put on top of it.
  const [onTop, setOnTop] = useState(false);
  const showTotal = meals.length === 0 && !onTop && (entry !== null || asTotal);

  return (
    <>
      {entry ? <Eaten kcal={entry.kcal} target={day.targetKcal} /> : null}
      {showTotal ? (
        <DayTotalForm date={date} initial={entry} onDone={onDone} onMeals={entry?.source === 'health_connect' ? null : () => (entry ? setOnTop(true) : setAsTotal(false))} />
      ) : (
        <MealForm date={date} meals={meals} usual={day.usual} onTotal={entry ? null : () => setAsTotal(true)} />
      )}
      {entry ? (
        <SwitchRow
          title={t.incomplete}
          subtitle={t.incompleteHint}
          value={!entry.complete}
          onChange={(on) => void setFoodIncomplete(db, date, on)}
        />
      ) : null}
    </>
  );
}

function Eaten({ kcal, target }: { kcal: number; target: number | null }) {
  return (
    <View style={styles.eaten}>
      <AppText variant="cardTitle">{target === null ? `${formatInteger(kcal)} ${t.kcal}` : t.eatenOf(formatInteger(kcal), formatInteger(target))}</AppText>
      {target === null ? null : <ProgressBar value={kcal} max={target} color="energy" />}
    </View>
  );
}

const styles = StyleSheet.create({
  eaten: { gap: spacing.sm },
});
