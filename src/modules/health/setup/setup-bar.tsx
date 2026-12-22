import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { listText } from '@/core/i18n/format';
import { Barbell, plateHeight, useSlideOn } from '@/core/ui/barbell';
import { Icon, type IconName } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { type ColorName, fonts, radius, useTheme } from '@/core/ui/theme';

import { setupText } from './strings';

export interface SetupPlate {
  label: string;
  icon: IconName;
  color: ColorName;
  /** The answer, once given; '' for one without a number. Null while it's still to come. */
  value: string | null;
}

const SIZES = { large: { tallest: 136, width: 62 }, small: { tallest: 76, width: 54 } } as const;

/**
 * The way through the setup: the bar of the first tab, with one plate per
 * question. An answer slides its plate on, carrying the answer itself, and a
 * tap on it goes back there.
 */
export function SetupBar({
  plates,
  current = null,
  size,
  onOpen,
}: {
  plates: readonly SetupPlate[];
  /** The question on screen; null marks them all as still open. */
  current?: number | null;
  size: keyof typeof SIZES;
  onOpen?: (index: number) => void;
}) {
  const { tallest } = SIZES[size];
  const label = current === null ? undefined : setupText.step(current + 1, plates.length);
  return (
    <View accessible={!onOpen} accessibilityLabel={label}>
      <Barbell tallest={tallest}>
        {plates.map((plate, i) => (
          <Plate key={plate.label} plate={plate} index={i} size={size} open={current === null || current === i} onOpen={onOpen} />
        ))}
      </Barbell>
    </View>
  );
}

function Plate({
  plate: { label, icon, color, value },
  index,
  size,
  open,
  onOpen,
}: {
  plate: SetupPlate;
  index: number;
  size: keyof typeof SIZES;
  open: boolean;
  onOpen?: (index: number) => void;
}) {
  const { colors } = useTheme();
  const { tallest, width } = SIZES[size];
  const on = value !== null;
  const slide = useSlideOn(on, index);
  const hue = colors[color];
  const ink = on ? colors.onPlate : open ? hue : colors.surfaceRaised;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={listText([label, value])}
      disabled={!on || !onOpen}
      onPress={() => onOpen?.(index)}
      style={[styles.slot, { height: tallest, width }]}>
      <Animated.View
        style={[
          styles.plate,
          { height: plateHeight(index, tallest) },
          on
            ? { backgroundColor: hue }
            : { backgroundColor: colors.background, borderColor: ink, borderWidth: 2, borderStyle: 'dashed' },
          slide,
        ]}>
        <Icon name={icon} size={size === 'large' ? 24 : 19} color={ink} />
        {value ? (
          <AppText numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: ink }]}>
            {value}
          </AppText>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { justifyContent: 'center' },
  plate: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', gap: 1, paddingHorizontal: 2 },
  value: { fontFamily: fonts.display, fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
