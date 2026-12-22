import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from './text';
import { radius, useTheme } from './theme';

/** One of a few, side by side, e.g. chart ranges. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.option, selected && { backgroundColor: colors.surfaceRaised }]}>
            <AppText variant="label" color={selected ? 'text' : 'textMuted'}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  option: { flex: 1, minHeight: 38, borderRadius: radius.md - 3, alignItems: 'center', justifyContent: 'center' },
});
