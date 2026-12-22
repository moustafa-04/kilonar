import { useEffect, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { isRtl } from '@/core/i18n/language';

import { fonts, spacing, touchTarget, useTheme } from './theme';
import { AppText } from './text';

/** Where a section's slot is: from the bar's start, in the reading direction. */
interface Slot {
  at: number;
  width: number;
}

const SLIDE = { duration: 220, easing: Easing.out(Easing.cubic) };
const FONT_SIZE = 15;
const WORD_PADDING = spacing.xs;

/**
 * A tab's sections side by side on one bar; the marker slides along it to the
 * one shown. Each slot is as wide as its word plus an equal share of what is
 * left, so five English words still fit a narrow phone. With large text on
 * one they all get smaller together, so that none is cut.
 */
export function SectionBar<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();
  const [barWidth, setBarWidth] = useState(0);
  const [slots, setSlots] = useState<Partial<Record<string, { x: number; width: number }>>>({});
  const [fit, setFit] = useState(1);
  const measured = slots[value];
  // Layouts are measured from the left; the marker starts where the reading does.
  const slot: Slot | null = measured && barWidth > 0 ? { at: isRtl ? barWidth - measured.x - measured.width : measured.x, width: measured.width } : null;

  const measure = (id: T) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setSlots((now) => (now[id]?.x === x && now[id]?.width === width ? now : { ...now, [id]: { x, width } }));
  };

  const widths = options.flatMap((o) => slots[o.value]?.width ?? []);
  const taken = widths.reduce((sum, width) => sum + width, 0);
  if (barWidth > 0 && widths.length === options.length && taken > barWidth + 1) {
    const padding = options.length * 2 * WORD_PADDING;
    setFit((fit * 0.99 * (barWidth - padding)) / (taken - padding));
    setSlots({});
  }
  const size = { fontSize: FONT_SIZE * fit };

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => {
        setBarWidth(e.nativeEvent.layout.width);
        setFit(1);
      }}
      style={styles.bar}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            onLayout={measure(o.value)}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [styles.option, pressed && { opacity: 0.7 }]}>
            {/* The bold word keeps the slot's width whether it is selected or not. */}
            <AppText numberOfLines={1} importantForAccessibility="no" style={[styles.label, size, styles.selected, !selected && styles.unseen]}>
              {o.label}
            </AppText>
            {selected ? null : (
              <AppText numberOfLines={1} color="textMuted" style={[styles.label, size, styles.over]}>
                {o.label}
              </AppText>
            )}
          </Pressable>
        );
      })}
      <View pointerEvents="none" style={[styles.rail, { backgroundColor: colors.border }]} />
      {slot ? <Marker slot={slot} color={colors.primary} /> : null}
    </View>
  );
}

function Marker({ slot, color }: { slot: Slot; color: string }) {
  // Placed at once where it first belongs; from then on it slides.
  const at = useSharedValue(slot.at);
  const width = useSharedValue(slot.width);

  useEffect(() => {
    at.value = withTiming(slot.at, SLIDE);
    width.value = withTiming(slot.width, SLIDE);
  }, [at, width, slot.at, slot.width]);

  // The first section is at the start: on the right in Arabic, so the marker moves left.
  const direction = isRtl ? -1 : 1;
  const place = useAnimatedStyle(() => ({ width: width.value, transform: [{ translateX: direction * at.value }] }));

  return (
    <Animated.View pointerEvents="none" style={[styles.markerSlot, place]}>
      <View style={[styles.marker, { backgroundColor: color }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: touchTarget },
  option: { flexGrow: 1, flexShrink: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: WORD_PADDING },
  label: { fontFamily: fonts.medium, lineHeight: 24 },
  selected: { fontFamily: fonts.semibold },
  unseen: { opacity: 0 },
  over: { position: 'absolute' },
  rail: { position: 'absolute', bottom: 1.5, start: 0, end: 0, height: 2, borderRadius: 1 },
  markerSlot: { position: 'absolute', bottom: 0, start: 0, height: 5, paddingHorizontal: spacing.sm },
  marker: { flex: 1, borderRadius: 3 },
});
