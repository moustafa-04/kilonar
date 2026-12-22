import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { type HostInstance, ScrollView, StyleSheet } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import { Button } from '@/core/ui/button';
import { AppText } from '@/core/ui/text';
import { spacing, useTheme } from '@/core/ui/theme';

import { getReport, MONTHLY_REPORTS } from './monthly';
import { monthLabel, ReportView } from './report-view';

/** One saved report, with "share as image". */
export function ReportScreen({ month }: { month: string }) {
  const { colors } = useTheme();
  const { data: report } = useDbQuery([MONTHLY_REPORTS], (db) => getReport(db, month), month);
  const sheet = useRef<HostInstance>(null);
  const [error, setError] = useState<string | null>(null);
  if (!report) return null;

  const share = async () => {
    try {
      const uri = await captureRef(sheet, { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: coreText.reports.title(monthLabel(month)) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <ReportView ref={sheet} report={report} />
      <Button label={coreText.reports.share} icon="share-variant" onPress={() => void share()} />
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.lg },
});
