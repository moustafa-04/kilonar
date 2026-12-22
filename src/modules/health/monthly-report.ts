import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatDecimal, formatDuration, formatInteger, formatSigned } from '@/core/i18n/format';
import type { ReportItem, ReportSection } from '@/core/reports/types';

import { loadDynamicTdee } from './dynamic-tdee';
import { loadSurplusEfficiency } from './efficiency-overview';
import { formatKg } from './format';
import { navyBodyFatPct, tapeOf } from './logic/body-fat';
import { programOn } from './logic/program';
import { regularityLevel, type RegularityLevel } from './logic/sleep-regularity';
import { settledFrom } from './logic/tdee';
import { trendOn } from './logic/trend';
import { verdictFor } from './logic/verdict';
import { listMeasurements } from './repo/measurements-repo';
import { healthSettings } from './settings';
import { loadMonthRegularity } from './sleep-regularity-overview';
import { healthText } from './strings';
import { ACTIVITY_DAY, DAILY_KNOWN } from './tables';
import { EFFICIENCY_TONES } from './weekly-review';
import { loadWeightOverview } from './weight-overview';

const t = healthText.report;
const kcal = healthText.nutrition.kcal;

const REGULARITY_TONES: Record<RegularityLevel, NonNullable<ReportItem['tone']>> = {
  regular: 'success',
  fair: 'neutral',
  irregular: 'warning',
};

const avg = (values: readonly number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);

/** The health part of the monthly report: weight, body, food, energy, surplus efficiency, sleep and steps. */
export async function healthMonthlyReport(db: Db, from: IsoDate, to: IsoDate): Promise<ReportSection | null> {
  const [weight, settings, measurements, days, activity, dynamic, efficiency, regularity] = await Promise.all([
    loadWeightOverview(db, to),
    healthSettings.load(db),
    listMeasurements(db),
    db.all<{ weight_kg: number | null; kcal: number | null; protein_g: number | null }>(
      `SELECT weight_kg, kcal, protein_g FROM ${DAILY_KNOWN} WHERE date >= ? AND date <= ?`,
      [from, to],
    ),
    db.all<{ steps: number | null; sleep_min: number | null; resting_hr: number | null }>(
      `SELECT steps, sleep_min, resting_hr FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`,
      [from, to],
    ),
    loadDynamicTdee(db, addDays(to, 1)),
    loadSurplusEfficiency(db, to),
    loadMonthRegularity(db, from, to),
  ]);
  const items: ReportItem[] = [];

  // Weight: trend from the end of the previous month (or the first weigh-in this month) to the end of this one.
  const before = trendOn(weight.trend, addDays(from, -1));
  const firstInMonth = weight.trend.find((p) => p.date >= from && p.date <= to);
  const start = before ?? firstInMonth?.trendKg ?? null;
  const startDate = before !== null ? addDays(from, -1) : (firstInMonth?.date ?? from);
  const end = trendOn(weight.trend, to);
  if (start !== null && end !== null) {
    const days = Math.max(1, daysBetween(startDate, to));
    const ratePct = ((((end - start) / days) * 7) / end) * 100;
    const program = programOn(weight.programs, to);
    // A month that saw the program's first weeks mostly saw water.
    const verdict = program && startDate >= (settledFrom(program.startDate) ?? startDate) ? verdictFor(program, ratePct) : null;
    items.push({
      label: t.weight,
      value: `${formatKg(Math.round(end * 10) / 10)} ${healthText.kg}`,
      detail: t.weightChange(formatSigned(end - start, 1), formatSigned(((end - start) / days) * 7, 2), formatSigned(ratePct, 2)),
      tone: verdict === null ? 'neutral' : verdict === 'on_track' ? 'success' : 'warning',
    });
  }

  // Waist and body fat: last measurement of the month vs the one before it.
  const inMonth = measurements.filter((m) => m.date <= to);
  const last = inMonth.filter((m) => m.date >= from).at(-1);
  if (last?.waistCm != null) {
    const before = inMonth.filter((m) => m.date < last.date && m.waistCm !== null).at(-1);
    items.push({
      label: healthText.measurements.fields.waistCm,
      value: `${formatDecimal(last.waistCm, 1, 1)} ${healthText.measurements.cm}`,
      detail: before?.waistCm != null ? formatSigned(last.waistCm - before.waistCm, 1) : undefined,
    });
  }
  const bf = inMonth
    .map((m) => ({ date: m.date, pct: navyBodyFatPct({ sex: settings.sex, heightCm: settings.heightCm, ...tapeOf(m) }) }))
    .filter((b) => b.pct !== null)
    .at(-1);
  if (bf?.pct != null) items.push({ label: healthText.bodyFat.title, value: `${formatDecimal(bf.pct, 1, 1)}%` });

  const kcals = days.flatMap((d) => (d.kcal === null ? [] : [d.kcal]));
  const proteins = days.flatMap((d) => (d.protein_g === null ? [] : [d.protein_g]));
  const avgKcal = avg(kcals);
  if (avgKcal !== null) {
    items.push({ label: t.avgKcal, value: `${formatInteger(avgKcal)} ${kcal}`, detail: t.loggedDays(kcals.length) });
  }
  const avgProtein = avg(proteins);
  if (avgProtein !== null) items.push({ label: t.avgProtein, value: `${formatInteger(avgProtein)} ${healthText.nutrition.grams}` });

  const tdees = dynamic.days.filter((d) => d.date >= from && d.date <= to && d.tdee !== null).map((d) => d.tdee ?? 0);
  const avgTdee = avg(tdees);
  if (avgTdee !== null) items.push({ label: t.tdee, value: `${formatInteger(avgTdee)} ${kcal}` });

  if (efficiency?.ok) {
    const e = efficiency.value;
    items.push({
      label: t.efficiency,
      value: healthText.efficiency.verdict[e.verdict].label,
      detail: t.efficiencyDetail(formatSigned(e.weightPct, 1), formatSigned(e.strengthPct, 1)),
      tone: EFFICIENCY_TONES[e.verdict],
    });
  }

  const sleep = avg(activity.flatMap((a) => (a.sleep_min === null ? [] : [a.sleep_min])));
  if (sleep !== null) items.push({ label: t.sleep, value: formatDuration(sleep) });
  if (regularity) {
    const level = regularityLevel(regularity.score);
    items.push({
      label: t.regularity,
      value: formatInteger(regularity.score),
      detail: t.regularityDetail(healthText.sleepRegularity.levels[level], t.weeks(regularity.weeks)),
      tone: REGULARITY_TONES[level],
    });
  }
  const steps = avg(activity.flatMap((a) => (a.steps === null ? [] : [a.steps])));
  if (steps !== null) items.push({ label: t.steps, value: formatInteger(steps) });
  const rhr = avg(activity.flatMap((a) => (a.resting_hr === null ? [] : [a.resting_hr])));
  if (rhr !== null) items.push({ label: healthText.activity.restingHr, value: `${formatInteger(rhr)} ${healthText.activity.bpm}` });

  return items.length > 0 ? { id: 'health', title: t.title, icon: 'heart-pulse', items } : null;
}
