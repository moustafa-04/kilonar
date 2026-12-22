import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { coreText } from '@/core/i18n/strings';
import type { AppModule, BriefItem } from '@/core/modules/types';
import { isShown } from '@/core/settings/core-settings';
import { useFeatures } from '@/core/settings/core-settings-context';
import { Card } from '@/core/ui/card';
import { forwardChevron, Icon } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing, useTheme } from '@/core/ui/theme';

import { briefTables, loadBrief } from './brief';
import { sectionHref } from './sections';

const TONE_COLORS: Record<BriefItem['tone'], ColorName> = { success: 'success', warning: 'warning', danger: 'danger', neutral: 'primary' };

/** The three things that matter most today, each opening the place that says more. */
export function BriefCard({ modules }: { modules: readonly AppModule[] }) {
  const { colors } = useTheme();
  const date = today();
  const features = useFeatures();
  const shown = modules.filter((m) => isShown(m, features));
  const { data } = useDbQuery(briefTables(shown), (db) => loadBrief(db, shown, date, features), `${date}|${features.join()}`);
  if (!data || data.length === 0) return null;

  return (
    <Card>
      {data.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          onPress={() => router.navigate(sectionHref(item.section))}
          style={({ pressed }) => [styles.line, pressed && { opacity: 0.6 }]}>
          <Icon name={item.icon} size={20} color={colors[TONE_COLORS[item.tone]]} />
          <View style={styles.flex}>
            <AppText>{item.text}</AppText>
            {item.detail ? (
              <AppText variant="caption" color="textMuted">
                {item.detail}
              </AppText>
            ) : null}
          </View>
          <Icon name={forwardChevron} size={20} color={colors.textMuted} />
        </Pressable>
      ))}
      {data.every((item) => item.tone === 'neutral' || item.tone === 'success') ? (
        <AppText variant="caption" color="textMuted">
          {coreText.today.briefCalm}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
});
