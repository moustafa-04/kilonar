import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';

import { coreText } from '@/core/i18n/strings';
import { useFeatures } from '@/core/settings/core-settings-context';
import { Icon, type IconName } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { fonts, spacing, ThemeTint, useTheme } from '@/core/ui/theme';

import { isTabShown, type TabId } from './sections';

interface TabLook {
  id: TabId;
  title: string;
  icon: IconName;
  activeIcon: IconName;
}

/** Route name → its tab. In RTL the first tab sits on the right. */
export const TABS: Record<string, TabLook> = {
  today: { id: 'home', title: coreText.tabs.home, icon: 'home-variant-outline', activeIcon: 'home-variant' },
  food: { id: 'food', title: coreText.tabs.food, icon: 'food-apple-outline', activeIcon: 'food-apple' },
  body: { id: 'body', title: coreText.tabs.body, icon: 'human-handsup', activeIcon: 'human-handsup' },
  gym: { id: 'gym', title: coreText.tabs.gym, icon: 'dumbbell', activeIcon: 'dumbbell' },
};

/** Four tabs (three without the gym), either side of the plate that logs anything from anywhere. */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const features = useFeatures();
  const buttons = state.routes.flatMap((route, index) => {
    const look = TABS[route.name];
    if (!look || !isTabShown(look.id, features)) return [];
    const focused = state.index === index;
    const onPress = () => {
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (event.defaultPrevented) return;
      // The open tab again: back to its first section.
      if (focused) router.setParams({ section: undefined });
      else navigateToTab(route.key);
    };
    return (
      <ThemeTint key={route.key} value={look.id}>
        <TabButton look={look} focused={focused} onPress={onPress} />
      </ThemeTint>
    );
  });
  const half = Math.ceil(buttons.length / 2);

  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, paddingBottom: insets.bottom }]}>
      {buttons.slice(0, half)}
      <View style={styles.middle}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={coreText.tabs.log}
          onPress={() => router.push('/log')}
          style={({ pressed }) => [styles.plate, { backgroundColor: colors.text, borderColor: colors.background }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <View style={[styles.ring, { borderColor: colors.background }]} />
          <Icon name="plus" size={30} color={colors.background} />
        </Pressable>
      </View>
      {buttons.slice(half)}
    </View>
  );
}

function TabButton({ look, focused, onPress }: { look: TabLook; focused: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={look.title}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && { opacity: 0.7 }]}>
      <Icon name={focused ? look.activeIcon : look.icon} size={24} color={focused ? colors.primary : colors.textMuted} />
      <AppText style={[styles.label, { color: focused ? colors.primary : colors.textMuted }, focused && styles.selected]}>{look.title}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingHorizontal: spacing.sm },
  tab: { flex: 1, height: 64, alignItems: 'center', justifyContent: 'center', gap: 1 },
  label: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 19 },
  selected: { fontFamily: fonts.semibold },
  middle: { width: 84, alignItems: 'center' },
  // Stands proud of the bar, cut out of it by a rim in the floor's color.
  plate: { width: 68, height: 68, borderRadius: 34, borderWidth: 5, marginTop: -18, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, opacity: 0.18 },
});
