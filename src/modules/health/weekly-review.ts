import { addDays, type IsoDate, startOfWeek } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatInteger, formatNumber, formatShortDate, formatSigned, listText } from '@/core/i18n/format';
import type { ReportItem, WeeklyItem } from '@/core/reports/types';

import { getCheckIn, getCurrentTarget } from './checkin';
import { loadSurplusEfficiency } from './efficiency-overview';
import { episodesUpTo, weekVsTrend } from './logic/fluctuation';
import { macroTargets, rangeStatus } from './logic/macros';
import { programOn } from './logic/program';
import type { TargetNote } from './logic/surplus';
import type { EfficiencyVerdict } from './logic/surplus-efficiency';
import { trendOn, trendRate } from './logic/trend';
import { judgedFrom, verdictFor } from './logic/verdict';
import { loadMacroBody } from './macro-body';
import { loadRecovery } from './recovery-overview';
import { healthText } from './strings';
import { ACTIVITY_DAY, DAILY_KNOWN } from './tables';
import { targetNoteText } from './target-note-text';
import { loadWeightOverview } from './weight-overview';

const t = healthText.weeklyReview;
const kg = healthText.kg;
const kcal = healthText.nutrition.kcal;
/** Fewer days than this say too little about a week. */
const MIN_DAYS = 3;
/** Eating this close to the target is on target: logging isn't more exact than that. */
const KCAL_ON_TARGET = 100;
/** A week's average this far from where the weeks before were heading is worth saying. */
const WEEK_GAP_KG = 0.3;
/** The reasons that explain a change, or no change; the rest describe how the target is built. */
const EXPLAINING: ReadonlySet<TargetNote['kind']> = new Set([
  'transition',
  'rate',
  'rateOk',
  'waist',
  'waistUnconfirmed',
  'bounded',
  'floor',
  'first',
  'minimum',
  'underweight',
  'capped',
  'calibration',
  'held',
  'steady',
  'creatineWater',
  'fluctuation',
]);

export const EFFICIENCY_TONES: Record<EfficiencyVerdict, NonNullable<ReportItem['tone']>> = {
  leanGain: 'success',
  weightWithoutStrength: 'warning',
  watch: 'neutral',
  notGaining: 'neutral',
};

const average = (values: readonly number[]) => (values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null);
const present = <T,>(values: readonly (T | null)[]): T[] => values.filter((v): v is T => v !== null);

interface DayRow {
  date: string;
  weight_kg: number | null;
  kcal: number | null;
  protein_g: number | null;
}

/**
 * The health lines of the weekly review, each against the week before: whether
 * the program is on track, weight, calories and protein as logged, steps,
 * recovery, surplus efficiency, and next week's target with the reasons
 * behind it.
 */
export async function healthWeeklyReview(db: Db, from: IsoDate, to: IsoDate): Promise<WeeklyItem[]> {
  const before = addDays(from, -7);
  const beforeEnd = addDays(from, -1);
  const [weight, body, recovery, efficiency, target, previousTarget, rows, steps] = await Promise.all([
    loadWeightOverview(db, to),
    loadMacroBody(db),
    loadRecovery(db, to),
    loadSurplusEfficiency(db, to),
    getCurrentTarget(db, addDays(to, 1)),
    getCurrentTarget(db, addDays(to, -1)),
    db.all<DayRow>(`SELECT date, weight_kg, kcal, protein_g FROM ${DAILY_KNOWN} WHERE date >= ? AND date <= ?`, [before, to]),
    db.all<{ date: string; steps: number | null }>(`SELECT date, steps FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`, [before, to]),
  ]);
  const thisWeek = rows.filter((r) => r.date >= from);
  const lastWeek = rows.filter((r) => r.date <= beforeEnd);
  const items: WeeklyItem[] = [];

  const program = programOn(weight.programs, to);
  // As of the week's end, without creatine's water, which isn't progress to judge by.
  const rate = trendRate(weight.energyTrend.filter((p) => p.date <= to));
  if (program && to < judgedFrom(program)) {
    items.push({ order: 5, label: t.progress, value: t.tooEarly, detail: t.tooEarlyDetail(formatShortDate(judgedFrom(program))) });
  } else if (program && rate) {
    const verdict = verdictFor(program, rate.pctPerWeek);
    items.push({
      order: 5,
      label: t.progress,
      value: healthText.verdicts[verdict],
      detail: t.progressDetail(program.name, formatSigned(rate.pctPerWeek, 2), formatSigned(program.rateMinPct, 2), formatSigned(program.rateMaxPct, 2)),
      tone: verdict === 'on_track' ? 'success' : 'warning',
    });
  }

  const weights = present(thisWeek.map((r) => r.weight_kg));
  const weightAvg = average(weights);
  const lastWeightAvg = average(present(lastWeek.map((r) => r.weight_kg)));
  const trendEnd = trendOn(weight.trend, to);
  if (weights.length >= MIN_DAYS && weightAvg !== null) {
    const shown = `${formatNumber(weightAvg, 1)} ${kg}`;
    const vs = weekVsTrend(weight.energyWeighIns, to);
    const parts = [
      trendEnd === null ? null : t.trendNow(formatNumber(trendEnd, 1)),
      lastWeightAvg === null ? null : t.lastWeek(`${formatNumber(lastWeightAvg, 1)} ${kg}`),
      vs && Math.abs(vs.gapKg) >= WEEK_GAP_KG ? t.vsTrend(formatSigned(vs.gapKg, 1)) : null,
    ];
    items.push({
      order: 10,
      label: t.weight,
      value: lastWeightAvg === null ? shown : `${shown} (${formatSigned(weightAvg - lastWeightAvg, 1)})`,
      detail: listText(parts),
    });
  }

  const episodes = episodesUpTo(weight.energyWeighIns, to, from).filter((e) => e.to >= from);
  if (episodes.length > 0) {
    const days = episodes.flatMap((e) => e.dates).filter((d) => d >= from && d <= to);
    items.push({
      order: 12,
      label: t.fluctuation,
      value: t.fluctuationDays(days.length),
      detail: listText(episodes.map((e) => t.fluctuationDetail(formatShortDate(e.from), e.direction, formatNumber(e.peakKg, 1)))),
      quiet: true,
    });
  }

  const eaten = thisWeek.flatMap((r) => (r.kcal === null ? [] : [{ date: r.date, kcal: r.kcal }]));
  const kcalAvg = average(eaten.map((e) => e.kcal));
  const lastKcalAvg = average(present(lastWeek.map((r) => r.kcal)));
  const targets = present(await Promise.all(eaten.map((e) => getCurrentTarget(db, e.date))));
  const targetAvg = average(targets);
  if (eaten.length >= MIN_DAYS && kcalAvg !== null) {
    const parts = [
      targetAvg === null ? null : t.goal(`${formatInteger(targetAvg)} ${kcal}`),
      lastKcalAvg === null ? null : t.lastWeek(`${formatInteger(lastKcalAvg)} ${kcal}`),
      t.days(eaten.length),
    ];
    items.push({
      order: 15,
      label: t.kcal,
      value: `${formatInteger(kcalAvg)} ${kcal}`,
      detail: listText(parts),
      tone: targetAvg === null ? 'neutral' : Math.abs(kcalAvg - targetAvg) <= KCAL_ON_TARGET ? 'success' : 'warning',
      quiet: true,
    });
  }

  const protein = present(thisWeek.map((r) => r.protein_g));
  const proteinAvg = average(protein);
  const lastProteinAvg = average(present(lastWeek.map((r) => r.protein_g)));
  if (protein.length >= MIN_DAYS && proteinAvg !== null && weightAvg !== null) {
    const range = macroTargets({ ...body, weightKg: weightAvg }, targetAvg ?? kcalAvg ?? 0).proteinG;
    const parts = [
      t.goal(`${formatInteger(range.min)}–${formatInteger(range.max)} ${t.grams}`),
      lastProteinAvg === null ? null : t.lastWeek(`${formatInteger(lastProteinAvg)} ${t.grams}`),
    ];
    items.push({
      order: 16,
      label: t.protein,
      value: `${formatInteger(proteinAvg)} ${t.grams}`,
      detail: listText(parts),
      tone: rangeStatus(proteinAvg, range) === 'below' ? 'warning' : 'success',
      quiet: true,
    });
  }

  const stepsAvg = average(present(steps.filter((s) => s.date >= from).map((s) => s.steps)));
  const lastStepsAvg = average(present(steps.filter((s) => s.date <= beforeEnd).map((s) => s.steps)));
  if (steps.filter((s) => s.date >= from && s.steps !== null).length >= MIN_DAYS && stepsAvg !== null) {
    items.push({
      order: 18,
      label: t.steps,
      value: formatInteger(stepsAvg),
      detail: lastStepsAvg === null ? undefined : t.lastWeek(formatInteger(lastStepsAvg)),
      quiet: true,
    });
  }

  const scores = recovery.history.flatMap((r) => (r.date >= from && r.date <= to && r.score !== null ? [r.score] : []));
  if (scores.length >= MIN_DAYS) {
    items.push({
      order: 30,
      label: t.recovery,
      value: formatInteger(scores.reduce((s, v) => s + v, 0) / scores.length),
      quiet: true,
    });
  }

  if (efficiency?.ok) {
    const e = efficiency.value;
    items.push({
      order: 40,
      label: healthText.efficiency.title,
      value: healthText.efficiency.verdict[e.verdict].label,
      detail: t.efficiencyDetail(formatSigned(e.weightPct, 1), formatSigned(e.strengthPct, 1)),
      tone: EFFICIENCY_TONES[e.verdict],
      quiet: true,
    });
  }

  if (target !== null) {
    const shown = `${formatInteger(target)} ${kcal}`;
    const change = previousTarget === null ? 0 : target - previousTarget;
    const checkIn = await getCheckIn(db, startOfWeek(addDays(to, 1), weight.weekStartDay));
    const reasons = (checkIn?.notes ?? []).filter((n) => EXPLAINING.has(n.kind)).map(targetNoteText);
    items.push({
      order: 50,
      label: t.target,
      value: change === 0 ? `${shown} (${t.noChange})` : `${shown} (${formatSigned(change)})`,
      detail: reasons.length > 0 ? reasons.join(' ') : undefined,
    });
  }
  return items;
}
