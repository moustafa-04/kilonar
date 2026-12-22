import { type ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';

import { isRtl } from '@/core/i18n/language';

import { spacing, useTheme } from './theme';

/** Big plates sit against the collar, small ones outside, as on a real bar. */
const SIZES = [1, 1, 0.88, 0.79, 0.69, 0.56, 0.5, 0.44];
/** The steel's measures below are drawn for plates this tall. */
const DRAWN_AT = 136;
/** How far out a plate starts before it slides on. */
const SLIDE = 220;

/** The height of the plate at `index`, counted from the collar out. */
export const plateHeight = (index: number, tallest: number): number =>
  Math.round(tallest * (SIZES[Math.min(index, SIZES.length - 1)] ?? 1));

/**
 * One end of a bar coming in from the screen's edge, with its plates in a row
 * from the collar out. `below`: room under it for what belongs to each plate.
 * Expects to stand in a page with the usual side padding, and reaches past it.
 */
export function Barbell({ tallest, below = 0, children }: { tallest: number; below?: number; children?: ReactNode }) {
  const { colors } = useTheme();
  const scale = tallest / DRAWN_AT;
  const steel = (height: number) => ({ height: height * scale, top: (tallest - height * scale) / 2 });
  return (
    <View style={[styles.stage, { height: tallest + below }]}>
      <View style={[styles.shaft, steel(12), { backgroundColor: colors.steelDark }]} />
      <View style={[styles.sleeve, steel(20), { backgroundColor: colors.steelDark }]} />
      <View style={[styles.collar, steel(44), { backgroundColor: colors.steel }]} />
      <View style={styles.plates}>{children}</View>
    </View>
  );
}

/**
 * For the plate's own view: slides it on from the open end of the sleeve once
 * it is `on`. Plates that are on from the start come in turn, by `index`.
 */
export function useSlideOn(on: boolean, index: number) {
  const still = useReducedMotion();
  const seated = useSharedValue(still || !on ? 1 : 0);
  useEffect(() => {
    if (still || !on) {
      seated.value = 1;
      return;
    }
    seated.value = 0;
    seated.value = withDelay(index * 60, withSpring(1, { damping: 17, stiffness: 150 }));
  }, [seated, still, on, index]);
  const out = isRtl ? -SLIDE : SLIDE;
  return useAnimatedStyle(() => ({
    opacity: Math.min(1, seated.value * 3),
    transform: [{ translateX: (1 - seated.value) * out }],
  }));
}

const styles = StyleSheet.create({
  // Out to the screen's edges: the bar comes in from the side.
  stage: { marginHorizontal: -spacing.lg },
  shaft: { position: 'absolute', start: 0, width: 26 },
  sleeve: { position: 'absolute', start: 26, end: spacing.sm, borderRadius: 5 },
  collar: { position: 'absolute', start: 18, width: 10, borderRadius: 4 },
  plates: { flexDirection: 'row', marginStart: 32, marginEnd: spacing.xl, gap: 3 },
});
