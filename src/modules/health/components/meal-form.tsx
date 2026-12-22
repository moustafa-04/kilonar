import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { IsoDate } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { formatDecimal, formatInteger, listText, parseDecimal } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Icon } from '@/core/ui/icon';
import { NumberField } from '@/core/ui/number-field';
import { AppText } from '@/core/ui/text';
import { TextField } from '@/core/ui/text-field';
import { radius, spacing, touchTarget, useTheme } from '@/core/ui/theme';

import { kcalOfMacros, matchingFoods, type MealValues } from '../logic/meals';
import { deleteMeal, type Meal, type NamedFood, saveMeal } from '../repo/meals-repo';
import { isValidKcal } from '../repo/nutrition-repo';
import { healthText } from '../strings';

const t = healthText.nutrition;
const MAX_USUAL = 8;

interface Typed {
  /** The meal being changed; null for a new one. */
  id: number | null;
  name: string;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
}

const EMPTY: Typed = { id: null, name: '', kcal: '', protein: '', carbs: '', fat: '' };
const typedOf = (meal: Meal): Typed => {
  const text = (value: number | null) => (value === null ? '' : formatDecimal(value, 0, 1));
  return { id: meal.id, name: meal.name ?? '', kcal: text(meal.kcal), protein: text(meal.proteinG), carbs: text(meal.carbsG), fat: text(meal.fatG) };
};

/** The day's food meal by meal: a name, its calories, the macros if they're known; what's usually eaten is one tap. */
export function MealForm({
  date,
  meals,
  usual,
  onTotal,
}: {
  date: IsoDate;
  meals: readonly Meal[];
  usual: readonly NamedFood[];
  /** One total for the whole day instead; null once there's food on it. */
  onTotal: (() => void) | null;
}) {
  const db = useDb();
  const [typed, setTyped] = useState<Typed>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Typed>) => {
    setTyped((now) => ({ ...now, ...patch }));
    setError(null);
  };

  const macros = { proteinG: parseDecimal(typed.protein), carbsG: parseDecimal(typed.carbs), fatG: parseDecimal(typed.fat) };
  const fromMacros = typed.kcal.trim() === '' ? kcalOfMacros(macros) : null;

  const save = async () => {
    const kcal = parseDecimal(typed.kcal) ?? fromMacros;
    if (kcal === null || !isValidKcal(kcal)) {
      setError(t.mealNeedsKcal);
      return;
    }
    await saveMeal(db, date, { name: typed.name.trim() || null, kcal, ...macros }, typed.id);
    set(EMPTY);
  };
  const addAgain = async (food: NamedFood) => {
    await saveMeal(db, date, food);
    set(EMPTY);
  };

  const suggestions = typed.id === null ? matchingFoods(usual, typed.name).slice(0, MAX_USUAL) : [];
  return (
    <>
      <TextField label={t.mealName} value={typed.name} onChange={(name) => set({ name })} />
      <View style={styles.numbers}>
        <NumberField label={t.short.kcal} value={typed.kcal} onChange={(kcal) => set({ kcal })} />
        <NumberField label={t.short.protein} value={typed.protein} onChange={(protein) => set({ protein })} />
        <NumberField label={t.short.carbs} value={typed.carbs} onChange={(carbs) => set({ carbs })} />
        <NumberField label={t.short.fat} value={typed.fat} onChange={(fat) => set({ fat })} />
      </View>
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : (
        <AppText variant="caption" color="textMuted">
          {fromMacros === null ? t.macrosOptional : t.fromMacros(formatInteger(fromMacros))}
        </AppText>
      )}
      <Button label={typed.id === null ? t.addMeal : t.saveMeal} icon={typed.id === null ? 'plus' : 'check'} onPress={() => void save()} />
      {typed.id === null ? null : <Button label={t.cancel} variant="secondary" onPress={() => set(EMPTY)} />}

      {suggestions.length > 0 ? (
        <View style={styles.part}>
          <AppText variant="label" color="textMuted">
            {t.usual}
          </AppText>
          <View style={styles.chips}>
            {suggestions.map((food) => (
              <UsualFood key={food.name} food={food} onPress={() => void addAgain(food)} />
            ))}
          </View>
        </View>
      ) : null}

      {meals.length > 0 ? (
        <View style={styles.part}>
          <AppText variant="label" color="textMuted">
            {t.dayMeals}
          </AppText>
          {meals.map((meal) => (
            <MealRow
              key={meal.id}
              meal={meal}
              onEdit={() => set(typedOf(meal))}
              onDelete={() => {
                void deleteMeal(db, date, meal.id);
                if (typed.id === meal.id) set(EMPTY);
              }}
            />
          ))}
        </View>
      ) : null}
      {onTotal ? <Button label={t.byTotal} variant="secondary" onPress={onTotal} /> : null}
    </>
  );
}

/** "بروتين 35، كارب 60": only what's known. */
const macroText = (meal: MealValues) =>
  listText([
    meal.proteinG === null ? null : t.gramsOf(t.protein, formatInteger(meal.proteinG)),
    meal.carbsG === null ? null : t.gramsOf(t.carbs, formatInteger(meal.carbsG)),
    meal.fatG === null ? null : t.gramsOf(t.fat, formatInteger(meal.fatG)),
  ]);

function MealRow({ meal, onEdit, onDelete }: { meal: Meal; onEdit: () => void; onDelete: () => void }) {
  const { colors } = useTheme();
  const name = meal.name ?? t.unnamed;
  const macros = macroText(meal);
  return (
    <View style={[styles.meal, { borderTopColor: colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityHint={t.editHint} onPress={onEdit} style={({ pressed }) => [styles.mealText, pressed && { opacity: 0.7 }]}>
        <View style={styles.flex}>
          <AppText numberOfLines={2}>{name}</AppText>
          {macros ? (
            <AppText variant="caption" color="textMuted">
              {macros}
            </AppText>
          ) : null}
        </View>
        <AppText variant="cardTitle">{formatInteger(meal.kcal)}</AppText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t.deleteMeal(name)} onPress={onDelete} style={styles.delete}>
        <Icon name="close" size={20} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

function UsualFood({ food, onPress }: { food: NamedFood; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.addAgain(food.name)}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? colors.surfaceRaised : colors.surfaceMuted }]}>
      <Icon name="plus" size={18} color={colors.primary} />
      <AppText variant="label" numberOfLines={1} style={styles.chipName}>
        {food.name}
      </AppText>
      <AppText variant="caption" color="textMuted">
        {formatInteger(food.kcal)}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  numbers: { flexDirection: 'row', gap: spacing.sm },
  part: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, minHeight: 44, maxWidth: '100%', borderRadius: radius.sm + 2, paddingHorizontal: spacing.md },
  chipName: { flexShrink: 1 },
  meal: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
  mealText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget + 4 },
  delete: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center', marginEnd: -spacing.md },
});
