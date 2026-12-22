import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing } from '@/core/ui/theme';

import { loadSurplusEfficiency } from '../efficiency-overview';
import type { EfficiencyVerdict } from '../logic/surplus-efficiency';
import { healthText } from '../strings';
import { DAILY_LOG } from '../tables';

const t = healthText.efficiency;

const VERDICT_COLOR: Record<EfficiencyVerdict, ColorName> = {
  leanGain: 'success',
  // Orange: a warning to watch, not an error.
  weightWithoutStrength: 'energy',
  watch: 'textMuted',
  notGaining: 'textMuted',
};

/** Today: is the surplus turning into muscle? Trend weight vs main-lift strength over 14 days. */
export function EfficiencyCard() {
  const date = today();
  // Settings change on every import, so new sessions show up too.
  const { data } = useDbQuery([DAILY_LOG, SETTINGS_TABLE], (db) => loadSurplusEfficiency(db, date), date);
  if (!data) return null;

  if (!data.ok) {
    return (
      <Card title={t.title} icon="scale-balance" accent="energy">
        <AppText color="textMuted">{t.missing[data.missing]}</AppText>
      </Card>
    );
  }

  const e = data.value;
  const verdict = t.verdict[e.verdict];
  const color = VERDICT_COLOR[e.verdict];
  return (
    <Card title={t.title} icon="scale-balance" accent="energy" note={t.basis(e.lifts)}>
      <Callout label={verdict.label} tone={color}>
        {verdict.text}
      </Callout>
      <View style={styles.row}>
        <Stat label={t.weight} value={`${formatSigned(e.weightPct, 1)}%`} detail={`${formatSigned(e.weightKg, 1)} ${healthText.kg}`} />
        <Stat label={t.strength} value={`${formatSigned(e.strengthPct, 1)}%`} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
});
