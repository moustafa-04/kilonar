import { type ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from './theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * A circular progress dial (WHOOP-style) that fills on mount and when the
 * value changes. `progress` is 0–1 (clamped); children sit in the center.
 */
export function Ring({
  progress,
  color,
  size = 100,
  stroke = 9,
  children,
}: {
  progress: number;
  color: string;
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const target = Math.min(1, Math.max(0, progress));
  const shown = useSharedValue(0);

  useEffect(() => {
    shown.value = withTiming(target, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [shown, target]);

  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - shown.value) }));

  return (
    <View style={{ width: size, height: size }}>
      {/* Always clockwise from the top, also in RTL. */}
      <Svg width={size} height={size} style={styles.rotated}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={animatedProps}
          fill="none"
        />
      </Svg>
      <View style={styles.center}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  rotated: { transform: [{ rotate: '-90deg' }] },
  center: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
});
