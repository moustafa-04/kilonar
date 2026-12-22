import type { Ref } from 'react';
import { type HostInstance, StyleSheet, View } from 'react-native';

import { APP_NAME } from '@/core/app-info';
import { formatShortDate } from '@/core/i18n/format';
import { coreText } from '@/core/i18n/strings';
import { Icon, type IconName } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { type ColorName, radius, spacing, useTheme } from '@/core/ui/theme';

import type { MonthlyReport, ReportItem } from './types';

export function monthLabel(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return `${coreText.months[(m ?? 1) - 1]} ${year}`;
}

const TONES: Record<NonNullable<ReportItem['tone']>, ColorName> = {
  success: 'success',
  warning: 'warning',
  neutral: 'text',
};

/** The report as one self-contained view, so it can also be captured as an image. */
export function ReportView({ report, ref }: { report: MonthlyReport; ref?: Ref<HostInstance> }) {
  const { colors } = useTheme();
  return (
    <View ref={ref} collapsable={false} style={[styles.sheet, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <AppText variant="caption" color="primary">
          {APP_NAME}
        </AppText>
        <AppText variant="title">{coreText.reports.title(monthLabel(report.month))}</AppText>
        {!report.complete ? (
          <AppText variant="caption" color="textMuted">
            {coreText.reports.partial(formatShortDate(report.to))}
          </AppText>
        ) : null}
      </View>

      {report.sections.length === 0 ? <AppText color="textMuted">{coreText.reports.empty}</AppText> : null}

      {report.sections.map((section) => (
        <View key={section.id} style={[styles.section, { backgroundColor: colors.surface }]}>
          <View style={styles.sectionTitle}>
            <Icon name={section.icon as IconName} size={20} color={colors.primary} />
            <AppText variant="heading">{section.title}</AppText>
          </View>
          {section.items.map((item) => (
            <View key={item.label} style={styles.item}>
              <View style={styles.flex}>
                <AppText color="textMuted">{item.label}</AppText>
                {item.detail ? <AppText variant="caption" color="textMuted">{item.detail}</AppText> : null}
              </View>
              <AppText variant="label" color={TONES[item.tone ?? 'neutral']}>
                {item.value}
              </AppText>
            </View>
          ))}
          {section.lists?.map((list) => (
            <View key={list.title} style={styles.list}>
              <AppText variant="label" color="textMuted">
                {list.title}
              </AppText>
              {list.entries.map((entry) => (
                <AppText key={entry} variant="caption">
                  • {entry}
                </AppText>
              ))}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: spacing.lg, gap: spacing.lg, borderRadius: radius.lg },
  header: { gap: 2 },
  section: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  list: { gap: 2, paddingTop: spacing.xs },
});
