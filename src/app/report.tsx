import { Stack, useLocalSearchParams } from 'expo-router';

import { coreText } from '@/core/i18n/strings';
import { ReportScreen } from '@/core/reports/report-screen';
import { monthLabel } from '@/core/reports/report-view';

/** /report?month=2026-10 */
export default function Report() {
  const { month = '' } = useLocalSearchParams<{ month?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: coreText.reports.title(monthLabel(month)) }} />
      <ReportScreen month={month} />
    </>
  );
}
