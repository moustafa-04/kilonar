import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isRtl } from '@/core/i18n/language';

import { AppText } from './text';
import { type ColorName, radius, touchTarget, useTheme } from './theme';

/**
 * A score from `min` to `max` picked by tapping or sliding along a bar of
 * steps (right to left in Arabic). The value is saved once, when the finger
 * lifts; while sliding only the bar follows. Low scores are green, high red.
 */
export function ScoreSlider({
  value,
  onChange,
  min = 1,
  max = 10,
  label,
}: {
  value: number | null;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const count = max - min + 1;
  const steps = Array.from({ length: count }, (_, i) => min + i);

  const valueAt = (x: number): number | null => {
    if (width <= 0) return null;
    const i = Math.max(0, Math.min(count - 1, Math.floor((x / width) * count)));
    // A row starts on the right in Arabic: the first step is the rightmost.
    return isRtl ? max - i : min + i;
  };
  const tone = (n: number): ColorName => (n <= min + (count * 3) / 10 - 1 ? 'success' : n <= min + (count * 6) / 10 - 1 ? 'warning' : 'danger');
  const shown = dragging ?? value;

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value ?? undefined }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const current = value ?? min - 1;
        if (e.nativeEvent.actionName === 'increment') onChange(Math.min(max, current + 1));
        if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(min, current - 1));
      }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // A vertical scroll must not take the finger away mid-slide.
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => setDragging(valueAt(e.nativeEvent.locationX))}
      onResponderMove={(e) => setDragging(valueAt(e.nativeEvent.locationX))}
      onResponderRelease={(e) => {
        const picked = valueAt(e.nativeEvent.locationX);
        setDragging(null);
        if (picked !== null) onChange(picked);
      }}
      onResponderTerminate={() => setDragging(null)}
      style={styles.track}>
      {steps.map((n) => {
        const on = shown !== null && n <= shown;
        return (
          <View
            key={n}
            pointerEvents="none"
            style={[
              styles.step,
              { backgroundColor: on ? colors[tone(n)] : colors.surfaceMuted, borderColor: n === shown ? colors.text : 'transparent' },
            ]}>
            <AppText variant="label" style={{ color: on ? colors.onPrimary : colors.textMuted }}>
              {String(n)}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', gap: 3, minHeight: touchTarget },
  step: {
    flex: 1,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm / 2,
    borderWidth: 2,
  },
});
