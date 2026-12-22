import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, type IsoDate } from '@/core/dates';
import { coreText } from '@/core/i18n/strings';

import { DateStepper } from './date-stepper';
import { AppText } from './text';
import { radius, spacing, useTheme } from './theme';

const JUMPS = [
  { days: -30, label: coreText.dates.jumps.monthBack },
  { days: -7, label: coreText.dates.jumps.weekBack },
  { days: 7, label: coreText.dates.jumps.weekForward },
  { days: 30, label: coreText.dates.jumps.monthForward },
] as const;

/** A day stepper with week and month jumps, for dates weeks or months away. Stays within [min, max]. */
export function DateJumper({
  date,
  onChange,
  min,
  max,
}: {
  date: IsoDate;
  onChange: (date: IsoDate) => void;
  min: IsoDate;
  max: IsoDate;
}) {
  const { colors } = useTheme();
  const clamp = (d: IsoDate) => (d < min ? min : d > max ? max : d);

  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
      <DateStepper date={date} onChange={(d) => onChange(clamp(d))} max={max} />
      <View style={styles.row}>
        {JUMPS.map((j) => (
          <Pressable
            key={j.days}
            accessibilityRole="button"
            hitSlop={4}
            onPress={() => onChange(clamp(addDays(date, j.days)))}
            style={[styles.chip, { backgroundColor: colors.surfaceRaised }]}>
            <AppText variant="label">{j.label}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, paddingBottom: spacing.sm, gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.sm },
  chip: {
    flexGrow: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm + 2,
  },
});
