import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { addDays, type IsoDate, today } from '@/core/dates';
import { coreText } from '@/core/i18n/strings';
import { formatDayBrief, formatDayLong, formatShortDate } from '@/core/i18n/format';

import { backChevron, forwardChevron, Icon } from './icon';
import { AppText } from './text';
import { spacing, touchTarget, useTheme } from './theme';

/** Narrower than this, a day is written briefly. */
const NARROW = 400;

function shortDay(date: IsoDate): string {
  const now = today();
  if (date === now) return coreText.dates.today;
  return date === addDays(now, -1) ? coreText.dates.yesterday : formatShortDate(date);
}

/**
 * Pick a day by stepping one day at a time (no native date picker needed).
 * Days after `max` (default: today) can't be chosen. `compact` fits it into
 * a card's title line.
 */
export function DateStepper({
  date,
  onChange,
  max = today(),
  compact = false,
}: {
  date: IsoDate;
  onChange: (date: IsoDate) => void;
  max?: IsoDate;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const canGoForward = date < max;
  // "Wednesday, 23 September" needs a wide phone to stay on one line.
  const longDay = useWindowDimensions().width < NARROW ? formatDayBrief(date) : formatDayLong(date);

  const size = compact ? 22 : 28;
  const button = [styles.button, compact && styles.compactButton];

  return (
    <View style={[styles.stepper, compact && styles.compact]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={coreText.dates.previousDay}
        onPress={() => onChange(addDays(date, -1))}
        hitSlop={compact ? 8 : undefined}
        style={button}>
        {/* The earlier day sits at the start of the row: on the right in Arabic. */}
        <Icon name={backChevron} size={size} color={colors.primary} />
      </Pressable>
      <AppText variant={compact ? 'label' : 'heading'} style={compact ? styles.compactLabel : styles.label}>
        {compact ? shortDay(date) : longDay}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={coreText.dates.nextDay}
        disabled={!canGoForward}
        onPress={() => onChange(addDays(date, 1))}
        hitSlop={compact ? 8 : undefined}
        style={[button, !canGoForward && { opacity: 0.3 }]}>
        <Icon name={forwardChevron} size={size} color={colors.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  button: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, textAlign: 'center' },
  compact: { gap: 0 },
  compactButton: { width: 36, height: 36 },
  compactLabel: { minWidth: 64, textAlign: 'center' },
});
