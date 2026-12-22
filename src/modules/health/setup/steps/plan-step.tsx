import { StyleSheet, View } from 'react-native';

import type { IsoDate } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatInteger } from '@/core/i18n/format';
import { Callout } from '@/core/ui/callout';
import { AppText } from '@/core/ui/text';
import { fonts, radius, spacing, useTheme } from '@/core/ui/theme';

import type { Range } from '../../logic/macros';
import { healthText } from '../../strings';
import { PROGRAMS, WEEKLY_CHECKINS } from '../../tables';
import { loadSetupPlan, type SetupPlan } from '../apply';
import { kgText } from '../draft';
import { setupText } from '../strings';
import { whenText } from '../when';

import { Part } from './parts';

const t = setupText.plan;
/** Less than this a day is no difference to speak of. */
const NOTICEABLE_KCAL = 30;
const round10 = (kcal: number) => Math.round(kcal / 10) * 10;

/** The first target, and in plain sentences where it comes from and where it leads. */
export function PlanStep({ date }: { date: IsoDate }) {
  const { data: plan } = useDbQuery([WEEKLY_CHECKINS, PROGRAMS], (db) => loadSetupPlan(db, date), date);
  if (!plan) return null;
  return (
    <>
      <View>
        <AppText variant="cardTitle" color="textMuted">
          {t.title[plan.type]}
        </AppText>
        <AppText variant="hero">
          {formatInteger(plan.kcal)}{' '}
          <AppText variant="heading" color="textMuted">
            {t.perDay}
          </AppText>
        </AppText>
      </View>
      <Callout onPage label={t.burn(formatInteger(round10(plan.tdee)))}>
        <View style={styles.lines}>
          <AppText>{gapLine(plan)}</AppText>
          {plan.goalKg !== null && plan.arrival !== null ? <AppText>{t.arrival(kgText(plan.goalKg), whenText(plan.arrival, date))}</AppText> : null}
          <AppText variant="caption" color="textMuted">
            {plan.fromSteps ? t.fromSteps : t.fromFormula}
          </AppText>
        </View>
      </Callout>
      {plan.atMinimum ? <AppText color="warning">{t.minimum(formatInteger(plan.kcal))}</AppText> : null}
      {plan.macros ? (
        <View style={styles.macros}>
          <Macro label={healthText.nutrition.protein} range={plan.macros.proteinG} />
          <Macro label={healthText.nutrition.carbs} range={plan.macros.carbsG} />
          <Macro label={healthText.nutrition.fat} range={plan.macros.fatG} />
        </View>
      ) : null}
      <Part title={t.nextTitle}>
        {t.next.map((line, i) => (
          <NextLine key={line} number={i + 1} text={line} />
        ))}
      </Part>
      <AppText variant="caption" color="textMuted">
        {t.disclaimer}
      </AppText>
    </>
  );
}

function gapLine(plan: SetupPlan): string {
  const gap = round10(plan.kcal - plan.tdee);
  const kg = formatDecimal(Math.abs(plan.kgPerWeek), 1, 1);
  if (Math.abs(gap) < NOTICEABLE_KCAL) return t.same;
  return gap < 0 ? t.under(formatInteger(-gap), kg) : t.over(formatInteger(gap), kg);
}

function Macro({ label, range }: { label: string; range: Range }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.macro, { backgroundColor: colors.field }]}>
      <AppText variant="cardTitle" numberOfLines={1} adjustsFontSizeToFit>
        {t.range(formatInteger(range.min), formatInteger(range.max))}
      </AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

/** One of the things to do from here, in their order. */
function NextLine({ number, text }: { number: number; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.next}>
      <View style={[styles.number, { backgroundColor: colors.field }]}>
        <AppText style={styles.digit}>{String(number)}</AppText>
      </View>
      <AppText style={styles.flex}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lines: { gap: 2 },
  macros: { flexDirection: 'row', gap: spacing.sm },
  macro: { flex: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  next: { flexDirection: 'row', gap: spacing.md },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  digit: { fontFamily: fonts.displaySemi, fontSize: 14, lineHeight: 22 },
});
