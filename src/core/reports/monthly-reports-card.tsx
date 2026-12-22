import { router } from 'expo-router';
import { useState } from 'react';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import { formatShortDate } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ListRow } from '@/core/ui/list-row';
import { LongList } from '@/core/ui/long-list';
import { AppText } from '@/core/ui/text';

import { generateReport, listReports, monthOfDate, MONTHLY_REPORTS, saveReport } from './monthly';
import { monthLabel } from './report-view';

const openReport = (month: string) => router.push({ pathname: '/report', params: { month } });

/** The monthly reports, latest first, and a button for this month's so far. */
export function MonthlyReportsCard() {
  const db = useDb();
  const { data: reports } = useDbQuery([MONTHLY_REPORTS], listReports);
  const [busy, setBusy] = useState(false);

  const generateCurrent = async () => {
    setBusy(true);
    try {
      const date = today();
      const report = await generateReport(db, monthOfDate(date), date);
      await saveReport(db, report);
      openReport(report.month);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={coreText.reports.monthly} icon="file-chart-outline">
      <Button label={coreText.reports.generate} icon="plus" disabled={busy} onPress={() => void generateCurrent()} />
      {reports && reports.length === 0 ? <AppText color="textMuted">{coreText.reports.none}</AppText> : null}
      <LongList items={reports ?? []} limit={6}>
        {(r) => (
          <ListRow
            key={r.month}
            icon="calendar-month-outline"
            title={coreText.reports.title(monthLabel(r.month))}
            subtitle={r.complete ? undefined : coreText.reports.partial(formatShortDate(r.to))}
            onPress={() => openReport(r.month)}
          />
        )}
      </LongList>
    </Card>
  );
}
