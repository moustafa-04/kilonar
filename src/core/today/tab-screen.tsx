import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { coreText } from '@/core/i18n/strings';
import { useFeatures } from '@/core/settings/core-settings-context';
import { Icon } from '@/core/ui/icon';
import { SectionBar } from '@/core/ui/section-bar';
import { AppText } from '@/core/ui/text';
import { spacing, ThemeTint, touchTarget, useTheme } from '@/core/ui/theme';

import { sectionLabel, type SectionOf, sectionsOf, type TabId } from './sections';

/** Sections not opened yet are built one by one after this pause, so switching to them is instant. */
const PRELOAD_MS = 350;

/**
 * A tab: its title and section bar stay put, the chosen section scrolls
 * under them. The section is in the route (`?section=tape`), so the brief,
 * the day's bar and notifications can open the exact place.
 */
export function TabScreen<T extends TabId>({
  tab,
  title,
  subtitle,
  content,
}: {
  tab: T;
  title: string;
  subtitle?: string;
  content: Record<SectionOf<T>, ReactNode>;
}) {
  return (
    <ThemeTint value={tab}>
      <TabFrame tab={tab} title={title} subtitle={subtitle} content={content} />
    </ThemeTint>
  );
}

function TabFrame({ tab, title, subtitle, content }: { tab: TabId; title: string; subtitle?: string; content: Record<string, ReactNode> }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ section?: string }>();
  const ids: readonly string[] = sectionsOf(tab, useFeatures());
  const active = ids.find((id) => id === params.section) ?? ids[0] ?? '';

  const [built, setBuilt] = useState<readonly string[]>([]);
  const waiting = ids.find((id) => id !== active && !built.includes(id));
  useEffect(() => {
    if (waiting === undefined) return;
    const timer = setTimeout(() => setBuilt((b) => [...b, waiting]), PRELOAD_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  // A section stays built once it has been shown.
  if (active !== '' && !built.includes(active)) setBuilt([...built, active]);

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.titleRow}>
          <View style={styles.titles}>
            <AppText variant="title" numberOfLines={1} style={styles.title}>
              {title}
            </AppText>
            {subtitle ? (
              <AppText variant="caption" color="textMuted" numberOfLines={1} style={styles.subtitle}>
                {subtitle}
              </AppText>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={coreText.tabs.settings}
            onPress={() => router.push('/settings')}
            style={({ pressed }) => [styles.gear, pressed && { opacity: 0.6 }]}>
            <Icon name="cog-outline" size={24} color={colors.textMuted} />
          </Pressable>
        </View>
        <SectionBar
          options={ids.map((id) => ({ value: id, label: sectionLabel(tab, id as never) }))}
          value={active}
          onChange={(section) => router.setParams({ section })}
        />
      </View>
      {ids.map((id) =>
        id === active || built.includes(id) ? (
          <ScrollView
            key={id}
            style={id === active ? styles.fill : styles.hidden}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled">
            {content[id]}
          </ScrollView>
        ) : null,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
  header: { paddingHorizontal: spacing.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  titles: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  // The date gives way first.
  title: { flexShrink: 0, maxWidth: '100%' },
  subtitle: { flexShrink: 1 },
  gear: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center', marginEnd: -spacing.md },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl + spacing.lg, gap: spacing.md },
});
