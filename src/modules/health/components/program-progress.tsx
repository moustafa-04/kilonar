import { StyleSheet, View } from 'react-native';

import { formatDecimal, formatNumber, formatShortDate } from '@/core/i18n/format';
import { ProgressBar } from '@/core/ui/progress-bar';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { formatKg } from '../format';
import { goalProgress } from '../logic/program';
import { inputFromBand } from '../logic/projection';
import { healthText } from '../strings';
import type { Program } from '../types';

const t = healthText.program;
const kg = (value: number) => `${formatKg(value)} ${healthText.kg}`;

/** How far a program has come: the kilograms toward its goal weight, or its weeks without one, and the pace it asks for. */
export function ProgramProgress({ program, week, trendKg }: { program: Program; week: number; trendKg: number | null }) {
  const progress = trendKg === null ? null : goalProgress(program, trendKg);
  const { low, high } = inputFromBand(program.type, program.rateMinPct, program.rateMaxPct);
  const range = (scale: number, digits: number, unit: string) =>
    program.type === 'maintain'
      ? `±${formatDecimal(high * scale, 0, digits)}${unit}`
      : `${formatDecimal(low * scale, 0, digits)}–${formatDecimal(high * scale, 0, digits)}${unit}`;
  const start = <Stat label={t.start} value={kg(program.startWeightKg)} detail={formatShortDate(program.startDate)} />;

  return (
    <>
      {progress ? (
        <View style={styles.progress}>
          <AppText variant="title">
            {formatNumber(progress.doneKg, 1)}
            <AppText variant="heading" color="textMuted">
              {` ${t.ofKg(formatDecimal(progress.totalKg, 0, 1))}`}
            </AppText>
          </AppText>
          <ProgressBar value={progress.doneKg} max={progress.totalKg} height={12} />
        </View>
      ) : program.plannedWeeks ? (
        <ProgressBar value={week} max={program.plannedWeeks} height={12} />
      ) : null}
      <View style={styles.row}>
        {start}
        {program.goalWeightKg !== null ? <Stat label={healthText.programForm.goalWeight} value={kg(program.goalWeightKg)} /> : null}
      </View>
      <Stat
        label={program.type === 'maintain' ? healthText.programForm.rateMaintain : t.targetRate}
        value={range(program.startWeightKg / 100, 2, ` ${healthText.kg}`)}
        detail={t.ofWeight(range(1, 2, '%'))}
      />
    </>
  );
}

const styles = StyleSheet.create({
  progress: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.lg },
});
