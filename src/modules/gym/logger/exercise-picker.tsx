import { useEffect, useState } from 'react';
import { BackHandler, FlatList, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { language } from '@/core/i18n/language';
import { listText } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { ChipGroup } from '@/core/ui/chip-group';
import { Icon } from '@/core/ui/icon';
import { ScreenHeader } from '@/core/ui/screen-header';
import { AppText } from '@/core/ui/text';
import { fonts, radius, spacing, touchTarget, useTheme } from '@/core/ui/theme';

import { exerciseLabel, isLifting, muscleOf } from '../catalog';
import { EXERCISES } from '../exercises';
import { plain, searchByText } from '@/core/i18n/search';
import { type Muscle, MUSCLE_ORDER } from '../muscles';
import { loadAddedExercises } from '../repo/gym-repo';
import { addExercise, exercisesByUse } from '../repo/workouts-repo';
import { gymText } from '../strings';
import { GYM_EXERCISES, GYM_SETS } from '../tables';

const t = gymText.logger.pick;
type Filter = Muscle | 'all';

const MUSCLES: readonly Muscle[] = MUSCLE_ORDER.filter((m) => m !== 'other');

/** Shorter than this isn't a name for a new exercise yet. */
const MIN_NAME = 3;

/** Both names, so either language finds it. */
const searchText = (name: string) => (exerciseLabel(name) === name ? name : `${exerciseLabel(name)} ${name}`);

/** The whole screen: every exercise, the ones done lately first, by muscle or by name; one that's missing can be added. */
export function ExercisePicker({ onPick, onClose }: { onPick: (name: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const { data } = useDbQuery([GYM_SETS, GYM_EXERCISES], async (db) => {
    const [added, used] = await Promise.all([loadAddedExercises(db), exercisesByUse(db)]);
    return [...new Set([...used.filter(isLifting), ...added.map((e) => e.name), ...EXERCISES.map((e) => e.name)])];
  });

  // Back closes the picker, not the workout under it.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const name = query.trim();
  const inMuscle = (data ?? []).filter((e) => filter === 'all' || muscleOf(e) === filter);
  const found = searchByText(inMuscle, searchText, query);
  const missing = data !== undefined && name.length >= MIN_NAME && !data.some((e) => plain(e) === plain(name) || plain(exerciseLabel(e)) === plain(name));

  if (adding) return <NewExercise name={name} onPick={onPick} onCancel={() => setAdding(false)} onClose={onClose} />;
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScreenHeader title={t.title} onBack={onClose} close />
      <View style={styles.search}>
        <View style={[styles.box, { backgroundColor: colors.surface }]}>
          <Icon name="magnify" size={22} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t.search}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={t.search}
            autoCorrect={false}
            style={[styles.input, { color: colors.text }]}
          />
        </View>
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
          {(['all', ...MUSCLES] as const).map((m) => {
            const on = filter === m;
            return (
              <Pressable
                key={m}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(m)}
                style={[styles.chip, { backgroundColor: on ? colors.primary : colors.surface }]}>
                <AppText variant="label" style={{ color: on ? colors.onPrimary : colors.text }}>
                  {m === 'all' ? t.all : gymText.muscles[m]}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        data={found}
        keyExtractor={(e) => e}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
        renderItem={({ item }) => <ExerciseRow name={item} onPress={() => onPick(item)} />}
        ListFooterComponent={
          data ? (
            <View style={styles.footer}>
              {found.length === 0 ? <AppText color="textMuted">{t.none}</AppText> : null}
              {missing ? <Button label={t.add(name)} icon="plus" variant="secondary" onPress={() => setAdding(true)} /> : null}
            </View>
          ) : undefined
        }
      />
    </KeyboardAvoidingView>
  );
}

function ExerciseRow({ name, onPress }: { name: string; onPress: () => void }) {
  const { colors } = useTheme();
  const label = exerciseLabel(name);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: colors.border }, pressed && { backgroundColor: colors.surface }]}>
      <AppText numberOfLines={1}>{label}</AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={1}>
        {listText([gymText.muscles[muscleOf(name)], language === 'ar' && label !== name && name])}
      </AppText>
    </Pressable>
  );
}

/** An exercise the catalog doesn't have: the muscle it targets, so its sets count. */
function NewExercise({ name, onPick, onCancel, onClose }: { name: string; onPick: (name: string) => void; onCancel: () => void; onClose: () => void }) {
  const db = useDb();
  const { colors } = useTheme();
  const [muscle, setMuscle] = useState<Muscle>('other');
  const add = async () => {
    await addExercise(db, name, muscle);
    onPick(name);
  };
  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <ScreenHeader title={t.title} onBack={onClose} close />
      <ScrollView contentContainerStyle={styles.form}>
        <AppText variant="heading">{name}</AppText>
        <AppText color="textMuted">{t.muscle}</AppText>
        <ChipGroup options={MUSCLE_ORDER.map((m) => ({ value: m, label: gymText.muscles[m] }))} value={muscle} onChange={setMuscle} />
        <Button label={t.add(name)} icon="plus" onPress={() => void add()} />
        <Button label={t.cancel} variant="secondary" onPress={onCancel} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  search: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  box: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md, paddingHorizontal: spacing.md },
  input: { flex: 1, minHeight: touchTarget, fontSize: 16, fontFamily: fonts.regular, paddingVertical: 0 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  chip: { minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.sm + 2 },
  row: { minHeight: 58, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  footer: { gap: spacing.md, paddingTop: spacing.lg },
  form: { padding: spacing.lg, gap: spacing.lg },
});
