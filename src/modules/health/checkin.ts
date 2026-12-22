import { addDays, daysBetween, type IsoDate, startOfWeek } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';
import { coreSettings } from '@/core/settings/core-settings';

import { loadDynamicTdee } from './dynamic-tdee';
import { calorieTarget } from './logic/calorie-target';
import { compositionCheck } from './logic/composition';
import { episodeOn, pushedByEpisode } from './logic/fluctuation';
import { isBelowHealthy } from './logic/healthy-weight';
import { activityFactor, minimumKcal } from './logic/profile';
import { programOn } from './logic/program';
import { smartSurplus, type TargetNote, type TdeeSource } from './logic/surplus';
import { dataIsStale, estimateTdee, settledFrom, type TdeeConfidence } from './logic/tdee';
import { judgedFrom, type Verdict, verdictFor } from './logic/verdict';
import { firstWeighInDate, listDailyKcal } from './repo/daily-log-repo';
import { listMeasurements } from './repo/measurements-repo';
import { healthSettings } from './settings';
import { WEEKLY_CHECKINS } from './tables';
import { loadWeightOverview } from './weight-overview';

const MIN_TDEE_PER_BMR = 1.2;
/** A weekly move smaller than this is within the estimate's noise. */
const TARGET_DEADBAND_KCAL = 50;

export interface CheckIn {
  /** The check-in day: the first day of the week. Data runs up to the day before. */
  weekStart: IsoDate;
  programId: number | null;
  trendKg: number | null;
  rateKgWk: number | null;
  ratePctWk: number | null;
  tdee: number | null;
  tdeeConfidence: TdeeConfidence | null;
  kcalTarget: number | null;
  /** Last week's target, to show the change. */
  previousTarget: number | null;
  tdeeSource: TdeeSource | null;
  /** Daily surplus (deficit when negative) on top of the TDEE, before the weekly cap. */
  surplusKcal: number | null;
  /** Why the target is what it is (surplus reasons, the 1.2 × BMR floor, the weekly cap). */
  notes: TargetNote[];
  verdict: Verdict | null;
  createdAt: string;
}

interface CheckInRow {
  week_start: string;
  program_id: number | null;
  trend_kg: number | null;
  rate_kg_wk: number | null;
  rate_pct_wk: number | null;
  tdee: number | null;
  tdee_confidence: TdeeConfidence | null;
  kcal_target: number | null;
  previous_target: number | null;
  tdee_source: TdeeSource | null;
  surplus_kcal: number | null;
  target_notes: string | null;
  verdict: Verdict | null;
  created_at: string;
}

function parseNotes(json: string | null): TargetNote[] {
  if (!json) return [];
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? (value as TargetNote[]) : [];
  } catch {
    return [];
  }
}

function toCheckIn(row: CheckInRow): CheckIn {
  return {
    weekStart: row.week_start,
    programId: row.program_id,
    trendKg: row.trend_kg,
    rateKgWk: row.rate_kg_wk,
    ratePctWk: row.rate_pct_wk,
    tdee: row.tdee,
    tdeeConfidence: row.tdee_confidence,
    kcalTarget: row.kcal_target,
    previousTarget: row.previous_target,
    tdeeSource: row.tdee_source,
    surplusKcal: row.surplus_kcal,
    notes: parseNotes(row.target_notes),
    verdict: row.verdict,
    createdAt: row.created_at,
  };
}

export async function getCheckIn(db: Db, weekStart: IsoDate): Promise<CheckIn | null> {
  const row = await db.first<CheckInRow>(`SELECT * FROM ${WEEKLY_CHECKINS} WHERE week_start = ?`, [weekStart]);
  return row ? toCheckIn(row) : null;
}

/** All check-ins, newest first. */
export async function listCheckIns(db: Db): Promise<CheckIn[]> {
  return (await db.all<CheckInRow>(`SELECT * FROM ${WEEKLY_CHECKINS} ORDER BY week_start DESC`)).map(toCheckIn);
}

/** The calorie target in force on `date`: from the latest check-in on or before it that has one. */
export async function getCurrentTarget(db: Db, date: IsoDate): Promise<number | null> {
  const row = await db.first<{ kcal_target: number }>(
    `SELECT kcal_target FROM ${WEEKLY_CHECKINS}
     WHERE week_start <= ? AND kcal_target IS NOT NULL ORDER BY week_start DESC LIMIT 1`,
    [date],
  );
  return row?.kcal_target ?? null;
}

/**
 * Computes the check-in for the week starting `weekStart` from data up to the day before.
 * `asOf`: recomputed later in the week, a program that started since then counts from now on.
 * The week of the first weigh-in has no day before it: its target stands on what there is by `asOf`.
 */
export async function computeCheckIn(db: Db, weekStart: IsoDate, now: Date = new Date(), asOf: IsoDate = weekStart): Promise<CheckIn> {
  const firstWeighIn = await firstWeighInDate(db);
  const firstWeek = firstWeighIn !== null && firstWeighIn >= weekStart && firstWeighIn <= asOf;
  const end = firstWeek ? asOf : addDays(weekStart, -1);
  const [overview, kcalByDate, settings, previousTarget, dynamic, measurements, previousProgram] = await Promise.all([
    loadWeightOverview(db, end),
    listDailyKcal(db),
    healthSettings.load(db),
    getCurrentTarget(db, addDays(weekStart, -1)),
    loadDynamicTdee(db, firstWeek ? asOf : weekStart),
    listMeasurements(db),
    db.first<{ program_id: number | null }>(
      `SELECT program_id FROM ${WEEKLY_CHECKINS}
       WHERE week_start < ? AND kcal_target IS NOT NULL ORDER BY week_start DESC LIMIT 1`,
      [weekStart],
    ),
  ]);

  const program = programOn(overview.programs, asOf > weekStart ? asOf : weekStart);
  const trendKg = overview.trend.at(-1)?.trendKg ?? null;
  const estimate = estimateTdee(kcalByDate, overview.energyTrend, end, {
    notBefore: settledFrom(program?.startDate),
    alpha: settings.trendAlpha,
  });

  // Prefer last week's calibrated day-by-day expenditure, then energy balance alone, then the
  // formulas alone (e.g. in a program's first weeks, before energy balance can be trusted).
  // Without step data: BMR × a factor for the day and the training described in the settings.
  const candidates: [TdeeSource, number | null][] = [
    ['calibrated', dynamic.avg7],
    ['scale', estimate?.tdee ?? null],
    ['model', dynamic.modelAvg7],
    ['bmr', dynamic.bmr !== null ? dynamic.bmr * activityFactor(settings.activityLevel, settings.trainingDaysPerWeek) : null],
  ];
  const found = candidates.find(([, value]) => value !== null);
  const tdeeSource = found ? found[0] : null;
  // Nobody who walks and trains spends less than ~1.2 × BMR; lower means missing calories or water weight.
  const floor = dynamic.bmr !== null ? dynamic.bmr * MIN_TDEE_PER_BMR : null;
  const unfloored = found?.[1] ?? null;
  const floored = unfloored !== null && floor !== null && unfloored < floor;
  const tdee = floored ? floor : unfloored;

  let surplusKcal: number | null = null;
  let notes: TargetNote[] = [];
  let target: number | null = null;
  if (tdee !== null && tdeeSource !== null && program && trendKg !== null) {
    // Only measurements after the transition: more food in the gut also widens the waist at first.
    const settled = settledFrom(program.startDate) ?? program.startDate;
    const waist = compositionCheck(
      measurements.filter((m) => m.date >= settled),
      overview.trend,
      program.type,
      settings.waistMaxCmPerMonth,
    );
    const smart = smartSurplus({
      programType: program.type,
      rateMinPct: program.rateMinPct,
      rateMaxPct: program.rateMaxPct,
      bodyWeightKg: trendKg,
      ratePctPerWeek: overview.energyRate?.pctPerWeek ?? null,
      // A program started later this week is on its first day.
      programDays: Math.max(0, daysBetween(program.startDate, weekStart)),
      tdeeSource,
      waistCmPerMonth: waist?.waistCmPerMonth ?? null,
      waistMaxCmPerMonth: settings.waistMaxCmPerMonth,
      waistUnconfirmed: waist?.unconfirmed ?? false,
    });
    // A cut ends where a healthy weight does, whether or not its goal said so.
    const underweight = program.type === 'cut' && isBelowHealthy(trendKg, settings.heightCm);
    surplusKcal = underweight ? 0 : smart.surplusKcal;
    notes = underweight ? [{ kind: 'underweight' }] : smart.notes;
    if (estimate) {
      notes.push({ kind: 'confidence', level: estimate.confidence, marginKcal: estimate.marginKcal, issues: estimate.issues });
    }
    if (tdeeSource === 'calibrated' && dynamic.step) notes.push({ kind: 'calibration', ...dynamic.step });
    if (overview.waterKg > 0) notes.push({ kind: 'creatineWater', kg: overview.waterKg });
    if (floored) notes.push({ kind: 'floor' });
    if (previousTarget === null && (tdeeSource === 'model' || tdeeSource === 'bmr')) notes.push({ kind: 'first' });
    // A new program must take effect, whatever the logs look like; so must the end of a deficit.
    const samePlan = previousProgram?.program_id === program.id && !underweight;
    if (previousTarget !== null && samePlan && dataIsStale(kcalByDate, overview.trend, end)) {
      target = previousTarget;
      notes.push({ kind: 'held' });
    } else {
      const result = calorieTarget({
        tdee,
        program,
        bodyWeightKg: trendKg,
        // A new phase takes effect at once: the weekly cap is for estimate noise, not for a change of plan.
        previousTarget: samePlan ? previousTarget : null,
        maxWeeklyChange: settings.kcalMaxWeeklyChange,
        surplusKcal,
        deadband: TARGET_DEADBAND_KCAL,
      });
      target = result.targetKcal;
      if (result.steady) notes.push({ kind: 'steady', rawKcal: result.rawKcal });
      if (result.capped && previousTarget !== null) notes.push({ kind: 'capped', rawKcal: result.rawKcal, maxKcal: settings.kcalMaxWeeklyChange });
      // A jump on the scale that may pass by next week doesn't get to ask for less food this week.
      const episode = episodeOn(overview.energyWeighIns, end);
      const changeKcal = previousTarget === null ? 0 : target - previousTarget;
      if (episode && samePlan && previousTarget !== null && pushedByEpisode(episode, changeKcal)) {
        notes.push({ kind: 'fluctuation', direction: episode.direction, kg: episode.peakKg, changeKcal, held: settings.fluctuationGuardOn });
        if (settings.fluctuationGuardOn) target = previousTarget;
      }
    }
    const minimum = minimumKcal(settings.sex);
    if (target < minimum) {
      target = minimum;
      notes.push({ kind: 'minimum', kcal: minimum });
    }
  }

  return {
    weekStart,
    programId: program?.id ?? null,
    trendKg,
    rateKgWk: overview.energyRate?.kgPerWeek ?? null,
    ratePctWk: overview.energyRate?.pctPerWeek ?? null,
    tdee,
    tdeeConfidence: estimate?.confidence ?? null,
    // Without a new estimate, keep last week's target.
    kcalTarget: target ?? previousTarget,
    previousTarget,
    tdeeSource,
    surplusKcal,
    notes,
    verdict: program && overview.energyRate && weekStart >= judgedFrom(program) ? verdictFor(program, overview.energyRate.pctPerWeek) : null,
    createdAt: now.toISOString(),
  };
}

export async function saveCheckIn(db: Db, c: CheckIn): Promise<void> {
  await db.run(
    `INSERT INTO ${WEEKLY_CHECKINS}
       (week_start, program_id, trend_kg, rate_kg_wk, rate_pct_wk, tdee, tdee_confidence,
        kcal_target, previous_target, tdee_source, surplus_kcal, target_notes, verdict, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(week_start) DO UPDATE SET
       program_id = excluded.program_id, trend_kg = excluded.trend_kg, rate_kg_wk = excluded.rate_kg_wk,
       rate_pct_wk = excluded.rate_pct_wk, tdee = excluded.tdee, tdee_confidence = excluded.tdee_confidence,
       kcal_target = excluded.kcal_target, previous_target = excluded.previous_target,
       tdee_source = excluded.tdee_source, surplus_kcal = excluded.surplus_kcal,
       target_notes = excluded.target_notes,
       verdict = excluded.verdict, created_at = excluded.created_at`,
    [
      c.weekStart,
      c.programId,
      c.trendKg,
      c.rateKgWk,
      c.ratePctWk,
      c.tdee,
      c.tdeeConfidence,
      c.kcalTarget,
      c.previousTarget,
      c.tdeeSource,
      c.surplusKcal,
      JSON.stringify(c.notes),
      c.verdict,
      c.createdAt,
    ],
  );
  notifyTablesChanged(WEEKLY_CHECKINS);
}

async function currentWeekStart(db: Db, date: IsoDate): Promise<IsoDate> {
  return startOfWeek(date, (await coreSettings.load(db)).weekStartDay);
}

/** Creates this week's check-in the first time the app runs in the week. Null before any weigh-in. */
export async function ensureWeeklyCheckIn(db: Db, date: IsoDate, now: Date = new Date()): Promise<CheckIn | null> {
  const weekStart = await currentWeekStart(db, date);
  const existing = await getCheckIn(db, weekStart);
  if (existing) return existing;
  const checkIn = await computeCheckIn(db, weekStart, now, date);
  if (checkIn.trendKg === null) return null;
  await saveCheckIn(db, checkIn);
  return checkIn;
}

/** Recomputes this week's check-in, e.g. after changing the program or late calories. */
export async function recalculateCheckIn(db: Db, date: IsoDate, now: Date = new Date()): Promise<CheckIn> {
  const checkIn = await computeCheckIn(db, await currentWeekStart(db, date), now, date);
  await saveCheckIn(db, checkIn);
  return checkIn;
}
