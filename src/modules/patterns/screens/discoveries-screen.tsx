import { Stack } from 'expo-router';
import { useState } from 'react';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatInteger, formatShortDate, formatTime, listText } from '@/core/i18n/format';
import type { MetricArea } from '@/core/modules/types';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';

import { FindingCard } from '../components/finding-card';
import { loadDiscoveries } from '../overview';
import { nothingFound } from '../render';
import { metricDefs, runAndSave } from '../repo';
import { patternText as t } from '../strings';
import { PATTERN_FEEDBACK, PATTERN_FINDINGS, PATTERN_RUNS } from '../tables';

type Filter = MetricArea | 'all';
const FILTERS: readonly Filter[] = ['all', 'training', 'sleep', 'activity', 'body', 'nutrition'];

/** Every discovery of the latest search, this week's news first, filterable by area. */
export function DiscoveriesScreen() {
  const db = useDb();
  const { data } = useDbQuery([PATTERN_RUNS, PATTERN_FINDINGS, PATTERN_FEEDBACK], loadDiscoveries, 'discoveries');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const defs = metricDefs();

  const runNow = async () => {
    setBusy(true);
    try {
      await runAndSave(db);
    } finally {
      setBusy(false);
    }
  };

  const run = data?.run ?? null;
  const findings = (data?.findings ?? []).filter((f) => filter === 'all' || f.area === filter);
  const weekKeys = new Set((data?.thisWeek ?? []).map((f) => f.key));
  const filled = new Set<Filter>(['all', ...(data?.findings ?? []).map((f) => f.area)]);

  return (
    <Page>
      <Stack.Screen options={{ title: t.title }} />
      <Card icon="magnify" title={t.subtitle} accent="primary">
        <AppText color="textMuted">
          {busy
            ? t.running
            : run
              ? t.lastRun(
                  listText([formatShortDate(today(new Date(run.runAt))), formatTime(run.runAt)]),
                  formatInteger(run.tests),
                  formatDecimal(run.ms / 1000, 1, 1),
                )
              : t.never}
        </AppText>
        <Button label={busy ? t.running : t.runNow} icon="magnify" disabled={busy} onPress={() => void runNow()} />
      </Card>

      {run && data?.findings.length === 0 ? (
        <Card>
          <AppText color="textMuted">{nothingFound(run)}</AppText>
        </Card>
      ) : null}

      {data && data.thisWeek.length > 0 ? (
        <>
          <AppText variant="overline" color="textMuted">
            {t.thisWeek}
          </AppText>
          {data.thisWeek.map((f) => (
            <FindingCard key={f.key} finding={f} defs={defs} />
          ))}
        </>
      ) : run && data && data.findings.length > 0 ? (
        <AppText color="textMuted">{t.noNew}</AppText>
      ) : null}

      {data && data.findings.length > data.thisWeek.length ? (
        <>
          <AppText variant="overline" color="textMuted">
            {t.all}
          </AppText>
          <ChipGroup options={FILTERS.filter((f) => filled.has(f)).map((f) => ({ value: f, label: t.areas[f] }))} value={filter} onChange={setFilter} />
          {findings
            .filter((f) => !weekKeys.has(f.key))
            .map((f) => (
              <FindingCard key={f.key} finding={f} defs={defs} />
            ))}
        </>
      ) : null}
    </Page>
  );
}
