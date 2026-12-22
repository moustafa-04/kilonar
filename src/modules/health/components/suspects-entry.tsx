import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { type IsoDate, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { DateStepper } from '@/core/ui/date-stepper';
import { Icon } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { TextField } from '@/core/ui/text-field';
import { spacing, touchTarget, useTheme } from '@/core/ui/theme';
import { ToggleChips } from '@/core/ui/toggle-chips';

import { type DigestionOverview, loadDigestion } from '../digestion-overview';
import { DIGESTION_RULES } from '../logic/digestion';
import { saveDigestionDay } from '../repo/digestion-repo';
import { healthSettings } from '../settings';
import { healthText } from '../strings';
import { DIGESTION_LOG, DIGESTION_SUPPLEMENTS, FOOD_ENTRIES } from '../tables';
import { DIGESTION_TAGS, type DigestionDay, type DigestionTag } from '../types';

const t = healthText.digestion;
const TAG_OPTIONS = DIGESTION_TAGS.map((value) => ({ value, label: t.tagNames[value] }));

/** The suspect foods and the supplements of one day, saved as they're tapped. */
export function SuspectsEntry({ data }: { data: DigestionOverview }) {
  const db = useDb();
  const { day } = data;
  const save = (patch: Partial<DigestionDay>) => void saveDigestionDay(db, { ...day, ...patch });
  const toggleTag = (tag: DigestionTag) =>
    save({ tags: day.tags.includes(tag) ? day.tags.filter((x) => x !== tag) : [...day.tags, tag] });
  const setCount = (name: string, count: number) =>
    save({ supplements: { ...day.supplements, [name]: Math.max(0, Math.min(DIGESTION_RULES.maxSupplementCount, count)) } });

  return (
    <View style={styles.box}>
      <AppText variant="label" color="textMuted">
        {t.tags}
      </AppText>
      <ToggleChips options={TAG_OPTIONS} selected={day.tags} onToggle={toggleTag} />
      {day.tags.includes('other') ? <OtherText key={day.date} saved={day.otherText ?? ''} onSave={(text) => save({ otherText: text })} /> : null}
      <Supplements data={data} onCount={setCount} />
    </View>
  );
}

/** The logging sheet: the same for any day. */
export function SuspectsLog({ onDone }: { onDone: () => void }) {
  const [date, setDate] = useState<IsoDate>(today());
  const { data } = useDbQuery(
    [DIGESTION_LOG, DIGESTION_SUPPLEMENTS, FOOD_ENTRIES, SETTINGS_TABLE],
    (d) => loadDigestion(d, date),
    date,
  );
  return (
    <>
      <DateStepper date={date} onChange={setDate} />
      {data?.date === date ? <SuspectsEntry data={data} /> : null}
      <Button label={healthText.quick.done} icon="check" onPress={onDone} />
    </>
  );
}

function OtherText({ saved, onSave }: { saved: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(saved);
  return (
    <View style={styles.inline}>
      <View style={styles.flex}>
        <TextField label={t.otherLabel} value={text} onChange={setText} />
      </View>
      {text.trim() !== saved ? <Button label={t.saveOther} icon="check" variant="secondary" onPress={() => onSave(text)} /> : null}
    </View>
  );
}

/** Each supplement with a − n + counter; another one can be added to the list. */
function Supplements({ data, onCount }: { data: DigestionOverview; onCount: (name: string, count: number) => void }) {
  const db = useDb();
  const { colors } = useTheme();
  const [adding, setAdding] = useState<string | null>(null);
  const add = async () => {
    const name = adding?.trim() ?? '';
    if (name !== '') {
      const settings = await healthSettings.load(db);
      if (!settings.digestionSupplements.includes(name)) {
        await healthSettings.save(db, 'digestionSupplements', [...settings.digestionSupplements, name]);
      }
    }
    setAdding(null);
  };
  return (
    <View>
      <View style={styles.counter}>
        <AppText variant="label" color="textMuted" style={styles.flex}>
          {t.supplements}
        </AppText>
        {adding === null ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setAdding('')}>
            <AppText variant="label" color="primary">
              {t.addSupplement}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {data.supplements.map((name) => {
        const count = data.day.supplements[name] ?? 0;
        return (
          <View key={name} style={styles.counter}>
            <AppText style={styles.flex}>{name}</AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${name} −`}
              hitSlop={8}
              disabled={count === 0}
              onPress={() => onCount(name, count - 1)}>
              <Icon name="minus-circle-outline" size={28} color={count === 0 ? colors.border : colors.primary} />
            </Pressable>
            <AppText variant="label" style={styles.count}>
              {t.capsules(count)}
            </AppText>
            <Pressable accessibilityRole="button" accessibilityLabel={`${name} +`} hitSlop={8} onPress={() => onCount(name, count + 1)}>
              <Icon name="plus-circle-outline" size={28} color={colors.primary} />
            </Pressable>
          </View>
        );
      })}
      {adding === null ? null : (
        <View style={styles.inline}>
          <View style={styles.flex}>
            <TextField label={t.addSupplement} value={adding} onChange={setAdding} />
          </View>
          <Button label={t.add} icon="plus" variant="secondary" onPress={() => void add()} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm + 2 },
  flex: { flex: 1 },
  inline: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  counter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget - 4 },
  count: { minWidth: 72, textAlign: 'center' },
});
