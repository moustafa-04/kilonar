import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useDb } from '@/core/db/db-provider';
import { formatDecimal, formatInteger, formatSigned } from '@/core/i18n/format';
import { Button } from '@/core/ui/button';
import { AppText } from '@/core/ui/text';
import { radius, spacing, useTheme } from '@/core/ui/theme';

import type { PhasePlan } from '../logic/next-phase';
import { inputFromBand } from '../logic/projection';
import { startProgram } from '../repo/programs-repo';
import { healthText } from '../strings';

const t = healthText.nextPhase;

/** In the forecast card, near the end of a phase: what comes next, its calories, and starting it in two taps. */
export function NextPhaseSection({ plan, tdee }: { plan: PhasePlan; tdee: number | null }) {
  const db = useDb();
  const { colors } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const p = plan.program;
  const rates = inputFromBand(p.type, p.rateMinPct, p.rateMaxPct);
  const range = `${formatDecimal(rates.low, 0, 2)}–${formatDecimal(rates.high, 0, 2)}%`;

  const start = async () => {
    setConfirming(false);
    await startProgram(db, { ...p, name: t.names[plan.kind] });
  };

  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceMuted }]}>
      <AppText variant="cardTitle" color="primary">
        {t.title}: {t.names[plan.kind]}
      </AppText>
      <AppText>{t.why[plan.kind](p.plannedWeeks ?? 0, range, p.goalBfPct === null ? null : formatDecimal(p.goalBfPct, 0, 1))}</AppText>
      <AppText variant="caption" color="textMuted">
        {plan.kcalPerDay === 0
          ? t.kcalSame(tdee === null ? null : formatInteger(tdee))
          : t.kcal(formatSigned(plan.kcalPerDay), tdee === null ? null : formatInteger(tdee + plan.kcalPerDay))}
      </AppText>
      {confirming ? (
        <>
          <AppText variant="caption" color="warning">
            {t.confirmText}
          </AppText>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button label={t.confirm} icon="check" onPress={() => void start()} />
            </View>
            <View style={styles.flex}>
              <Button label={t.cancel} variant="secondary" onPress={() => setConfirming(false)} />
            </View>
          </View>
        </>
      ) : (
        <Button label={t.start} icon="flag-variant-outline" onPress={() => setConfirming(true)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  box: { borderRadius: radius.md, padding: spacing.md + 2, gap: spacing.sm },
});
