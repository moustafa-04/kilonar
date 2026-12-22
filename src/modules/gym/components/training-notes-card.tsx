import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDuration, formatInteger, formatShortDate, formatSigned, listText } from '@/core/i18n/format';
import { Card } from '@/core/ui/card';
import { LongList } from '@/core/ui/long-list';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { variantOf } from '../logic/strength';
import { loadTrainingNotes, type ReadNote } from '../notes-overview';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.notes;
const CAUSE_COLORS = { recovery: 'warning', training: 'success', unknown: 'textMuted' } as const;

/** Log section: effort notes next to that day's sleep and resting HR. Hidden without any. */
export function TrainingNotesCard() {
  const date = today();
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS], (db) => loadTrainingNotes(db, date), date);
  if (!data || data.length === 0) return null;
  return (
    <Card title={t.title} icon="note-text-outline" note={t.hint}>
      <LongList items={data} limit={3}>
        {(n) => <NoteRow key={`${n.note.date}|${n.note.exercise ?? ''}|${n.note.text}`} read={n} />}
      </LongList>
    </Card>
  );
}

function NoteRow({ read }: { read: ReadNote }) {
  const { note, readiness, cause } = read;
  const where = listText([formatShortDate(note.date), variantOf(note.title)]);
  const body = listText([
    readiness?.sleepMin != null &&
      t.sleep(formatDuration(readiness.sleepMin), readiness.sleepDeltaMin === null ? null : formatSigned(Math.round(readiness.sleepDeltaMin))),
    readiness?.restingHr != null &&
      t.rhr(formatInteger(readiness.restingHr), readiness.rhrDelta === null ? null : formatSigned(readiness.rhrDelta, 0)),
  ]);
  return (
    <View style={styles.row}>
      <AppText variant="caption" color="textMuted">
        {where}
      </AppText>
      <AppText>{t.line(note.exercise === null ? t.workout : exerciseLabel(note.exercise), note.text)}</AppText>
      {body ? <AppText variant="caption">{body}</AppText> : null}
      <AppText variant="caption" color={CAUSE_COLORS[cause]}>
        {t.cause[cause]}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 2, paddingVertical: spacing.sm },
});
