import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useDb } from '@/core/db/db-provider';
import { formatDate, formatInteger } from '@/core/i18n/format';
import { sectionHref } from '@/core/today/sections';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Page } from '@/core/ui/page';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { inAnotherLanguage } from '../catalog';
import { importHevy, type ImportSummary } from '../hevy/import';
import { type HevyExport, HevyFormatError, parseHevyCsv } from '../hevy/parse-hevy';
import { pickHevyFile } from '../hevy/pick-file';
import { gymText } from '../strings';

const t = gymText.import;

type State =
  | { phase: 'reading' }
  | { phase: 'preview'; data: HevyExport }
  | { phase: 'importing' }
  | { phase: 'done'; summary: ImportSummary }
  | { phase: 'error'; problem: Problem };

/** What went wrong in the app's language, and the technical detail when there is more to it. */
interface Problem {
  text: string;
  detail: string | null;
}

function problemOf(error: unknown): Problem {
  const detail = error instanceof Error ? error.message : String(error);
  if (!(error instanceof HevyFormatError)) return { text: t.error, detail };
  return { text: t.errors[error.code], detail: error.code === 'badRow' ? detail : null };
}

const readExport = async (uri: string): Promise<HevyExport> => parseHevyCsv(await new File(uri).text());

type Source = { uri: string; name: string | undefined };

/**
 * Imports a Hevy CSV: opened with a file from the share menu, or empty to
 * pick one here. The picked file stays in this screen's state; nothing
 * navigates after the picker returns (see pickHevyFile).
 */
export function ImportScreen({ uri, name }: { uri?: string; name?: string }) {
  const [source, setSource] = useState<Source | null>(uri ? { uri, name } : null);
  const [pickError, setPickError] = useState<string | null>(null);

  const pick = async () => {
    try {
      const file = await pickHevyFile();
      if (file) setSource(file);
    } catch (error) {
      setPickError(error instanceof Error ? error.message : String(error));
    }
  };

  if (!source) {
    return (
      <Page>
        <Card title={t.title} icon="file-upload-outline">
          <AppText color="textMuted">{t.howTo}</AppText>
          <Button label={t.pickFile} icon="file-document-outline" onPress={() => void pick()} />
          {pickError ? (
            <AppText variant="caption" color="danger" style={styles.ltr}>
              {pickError}
            </AppText>
          ) : null}
        </Card>
      </Page>
    );
  }

  return <ImportFlow key={source.uri} source={source} onPickAnother={() => void pick()} />;
}

/** Reads one file, shows its contents, imports on confirmation. */
function ImportFlow({ source, onPickAnother }: { source: Source; onPickAnother: () => void }) {
  const db = useDb();
  const { uri, name } = source;
  const [state, setState] = useState<State>({ phase: 'reading' });

  useEffect(() => {
    let cancelled = false;
    readExport(uri).then(
      (data) => !cancelled && setState({ phase: 'preview', data }),
      (error: unknown) => !cancelled && setState({ phase: 'error', problem: problemOf(error) }),
    );
    return () => {
      cancelled = true;
    };
  }, [uri]);

  const confirm = async (data: HevyExport) => {
    setState({ phase: 'importing' });
    try {
      setState({ phase: 'done', summary: await importHevy(db, data) });
    } catch (error) {
      setState({ phase: 'error', problem: problemOf(error) });
    }
  };

  return (
    <Page>
      <Card title={t.title} icon="file-upload-outline">
        {name ? <Stat label={t.file} value={name} /> : null}

        {state.phase === 'reading' ? <AppText color="textMuted">{t.reading}</AppText> : null}
        {state.phase === 'importing' ? <AppText color="textMuted">{t.importing}</AppText> : null}

        {state.phase === 'preview' ? <Preview data={state.data} onConfirm={() => void confirm(state.data)} /> : null}

        {state.phase === 'done' ? <Result summary={state.summary} /> : null}

        {state.phase === 'error' ? (
          <>
            <AppText color="danger">{state.problem.text}</AppText>
            {state.problem.detail ? (
              <AppText variant="caption" color="textMuted" style={styles.ltr}>
                {state.problem.detail}
              </AppText>
            ) : null}
            <Button label={t.another} icon="file-document-outline" variant="secondary" onPress={onPickAnother} />
          </>
        ) : null}
      </Card>
    </Page>
  );
}

function Preview({ data, onConfirm }: { data: HevyExport; onConfirm: () => void }) {
  const dates = data.workouts.map((w) => w.date).sort();
  const first = dates[0];
  const last = dates.at(-1);
  const exercises = [...new Set(data.sets.map((s) => s.exercise))];
  return (
    <>
      <AppText variant="label" color="textMuted">
        {t.preview}
      </AppText>
      <View style={styles.row}>
        <Stat label={t.workouts} value={formatInteger(data.workouts.length)} />
        <Stat label={t.sets} value={formatInteger(data.sets.length)} />
        <Stat label={t.exercises} value={formatInteger(exercises.length)} />
      </View>
      {first && last ? <Stat label={t.range} value={t.rangeValue(formatDate(first), formatDate(last))} /> : null}
      {inAnotherLanguage(exercises) ? <AppText color="textMuted">{t.otherLanguage}</AppText> : null}
      <Button label={t.confirm} icon="check" onPress={onConfirm} />
    </>
  );
}

function Result({ summary }: { summary: ImportSummary }) {
  const nothingNew = summary.newWorkouts + summary.newSets + summary.updatedSets + summary.removedSets === 0;
  return (
    <>
      <AppText variant="heading" color="success">
        {t.done}
      </AppText>
      {nothingNew ? (
        <AppText color="textMuted">{t.unchanged}</AppText>
      ) : (
        <View style={styles.row}>
          <Stat label={t.newWorkouts} value={formatInteger(summary.newWorkouts)} />
          <Stat label={t.newSets} value={formatInteger(summary.newSets)} />
          <Stat label={t.updatedSets} value={formatInteger(summary.updatedSets)} />
          <Stat label={t.removedSets} value={formatInteger(summary.removedSets)} />
        </View>
      )}
      <Button label={t.back} icon="dumbbell" onPress={() => router.replace(sectionHref('gym.log'))} />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  ltr: { writingDirection: 'ltr', textAlign: 'left' },
});
