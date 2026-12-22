import { StyleSheet, View } from 'react-native';

import { AppText } from './text';
import type { ColorName } from './theme';

/** A small labelled number: label on top, value, optional detail line. */
export function Stat({
  label,
  value,
  detail,
  detailColor = 'textMuted',
}: {
  label: string;
  value: string;
  detail?: string;
  detailColor?: ColorName;
}) {
  return (
    <View style={styles.stat}>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      <AppText variant="heading">{value}</AppText>
      {detail ? (
        <AppText variant="caption" color={detailColor}>
          {detail}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, gap: 2 },
});
