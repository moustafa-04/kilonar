import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { listCheckIns } from './checkin';
import { compositionCheck } from './logic/composition';
import { deviations } from './logic/fluctuation';
import { type FatForecast, fatForecast, type FirstStop, firstStop, type WeightForecast, weightForecast } from './logic/forecast';
import {
  type CleanWaist,
  cleanWaistOn,
  type ExclusionReason,
  exclusionOf,
  type LimitStatus,
  limitStatus,
  saltDays,
  streakThrough,
} from './logic/limit-guard';
import { nextPhase, type PhasePlan } from './logic/next-phase';
import { phaseTimeline } from './logic/phase-plan';
import { settledFrom } from './logic/tdee';
import { computeTrend, trendOn, trendRate } from './logic/trend';
import { listMeasurements } from './repo/measurements-repo';
import { stepName } from './phase-plan-text';
import { listPlannedPhases } from './repo/phase-plan-repo';
import { plannedEndDate } from './repo/programs-repo';
import { listUnreliableDays } from './repo/unreliable-days-repo';
import { healthSettings } from './settings';
import { DAILY_LOG } from './tables';
import type { Program, UnreliableReason } from './types';
import { loadWeightOverview } from './weight-overview';

/** An older weigh-in and the trend's pace is no longer today's. */
const MAX_WEIGH_IN_AGE_DAYS = 7;

export interface LimitCheck {
  status: LimitStatus;
  /** Days in a row, through today, the clean numbers have been at or past it. */
  streakDays: number;
}

/** The body-fat limit and the goal weight, judged on clean numbers only (see LIMIT_RULES), and what they stand on. */
export interface LimitGuard {
  /** Null without a body-fat limit (or goal, in a cut) or a body-fat estimate. */
  fat: LimitCheck | null;
  /** Null without a goal weight. */
  goal: LimitCheck | null;
  /** Trend weight from the weigh-ins that count. */
  trendKg: number;
  /** The waist judged: the average of the last clean measurements. */
  waist: CleanWaist | null;
  /** The latest waist measurement, when it was left out. */
  excludedWaist: { date: IsoDate; cm: number; reasons: ExclusionReason[] } | null;
  /** Why today's weigh-in is left out; empty when it counts or there isn't one. */
  todayWeight: ExclusionReason[];
  /** Today's reasons marked by hand. */
  todayUnreliable: UnreliableReason[];
  /** The phase kept on by hand until then: no alert to move on before it. */
  holdUntil: IsoDate | null;
}

export interface ProgramForecast {
  program: Program;
  /** From the clean weigh-ins: salty and unreliable mornings left out. */
  weight: WeightForecast;
  /** From the clean waist average. */
  fat: FatForecast | null;
  /** What the body-fat forecast is waiting for; null when there is one. 'clean': every waist measurement was left out. */
  fatMissing: 'waist' | 'neck' | 'hip' | 'clean' | null;
  /** Where the clean numbers are heading first. */
  stop: FirstStop | null;
  guard: LimitGuard;
  /**
   * The phase to start once the limit or the goal held 5 days on the clean
   * numbers, or the planned end is close; null until then, and while the phase is kept on by hand.
   */
  next: PhasePlan | null;
  /** The next phase of their own plan, when one is ahead: it replaces the suggestion, and ends this one the day before. */
  plannedNext: { name: string; startDate: IsoDate; startsIn: number } | null;
  /**
   * The fat limit held on the clean numbers before the bulk's planned end: the
   * next step of the plan could come forward. Offered, never done by itself.
   */
  advance: { name: string; startDate: IsoDate } | null;
  /** The latest check-in's maintenance estimate, for the next phase's calories. */
  tdee: number | null;
  /** While the program's first weeks last, no pace is read from the scale: the day it starts to be. */
  judgedFrom: IsoDate | null;
}

/** Where the running program is heading at today's pace; null without a program or any weigh-in. */
export async function loadProgramForecast(db: Db, date: IsoDate): Promise<ProgramForecast | null> {
  const [overview, measurements, settings, checkIns, sodiumRows, unreliable, phases] = await Promise.all([
    loadWeightOverview(db, date),
    listMeasurements(db),
    healthSettings.load(db),
    listCheckIns(db),
    db.all<{ date: string; sodium_mg: number }>(`SELECT date, sodium_mg FROM ${DAILY_LOG} WHERE sodium_mg IS NOT NULL AND date <= ?`, [date]),
    listUnreliableDays(db),
    listPlannedPhases(db),
  ]);
  const program = overview.program;
  if (!program) return null;
  const planned = phaseTimeline(phases, program, date).next;

  // Salty mornings (yesterday's sodium, or the fluctuation guard's call) and days marked unreliable stay out.
  const sodiumByDate = new Map(sodiumRows.map((r) => [r.date, r.sodium_mg]));
  const upToDate = <T extends { date: IsoDate }>(rows: readonly T[]) => rows.filter((r) => r.date <= date);
  const salt = saltDays(sodiumByDate, deviations(upToDate(overview.energyWeighIns)));
  const counts = (d: IsoDate) => exclusionOf(d, salt, unreliable).length === 0;
  const cleanTrend = computeTrend(upToDate(overview.weighIns).filter((w) => counts(w.date)), settings.trendAlpha, date);
  // Creatine's water is a one-time step, not a pace: the rate without it is the one that continues.
  const cleanEnergyTrend = computeTrend(upToDate(overview.energyWeighIns).filter((w) => counts(w.date)), settings.trendAlpha, date);
  const fromKg = cleanTrend.at(-1)?.trendKg ?? null;
  if (fromKg === null) return null;

  const fresh = overview.lastWeighIn !== null && daysBetween(overview.lastWeighIn.date, date) <= MAX_WEIGH_IN_AGE_DAYS;
  const endDate = planned ? addDays(planned.step.startDate, -1) : plannedEndDate(program);
  const rate = trendRate(cleanEnergyTrend) ?? trendRate(cleanTrend);
  const paced = fresh && overview.judgedFrom === null;
  const weight = weightForecast({ program, endDate, fromKg, ratePct: paced ? (rate?.pctPerWeek ?? null) : null, date });

  // The waist: bloated, salty and unreliable measurements left out, the last 3 clean ones averaged.
  const waists = upToDate(measurements).flatMap((m) => (m.waistCm === null ? [] : [{ date: m.date, cm: m.waistCm, state: m.waistState ?? null, bowel: m.bowelState ?? null }]));
  const cleanWaists = waists.filter((w) => exclusionOf(w.date, salt, unreliable, w.state).length === 0);
  const cleanDates = new Set(cleanWaists.map((w) => w.date));
  const latestWaist = waists.at(-1);
  const latestWaistReasons = latestWaist ? exclusionOf(latestWaist.date, salt, unreliable, latestWaist.state) : [];
  const waistNow = cleanWaistOn(cleanWaists, date);
  const latestOf = (field: 'neckCm' | 'hipCm') => upToDate(measurements).filter((m) => m[field] != null).at(-1)?.[field] ?? null;
  const neckCm = latestOf('neckCm');
  const hipCm = latestOf('hipCm');
  // Only measurements after the transition: more food in the gut also widens the waist at first.
  const settled = settledFrom(program.startDate) ?? program.startDate;
  const pace = compositionCheck(
    measurements.filter((m) => m.date >= settled && m.waistCm !== null && cleanDates.has(m.date)),
    cleanTrend,
    program.type,
    settings.waistMaxCmPerMonth,
  );
  const fat =
    waistNow && neckCm !== null
      ? fatForecast({
          programType: program.type,
          goalBfPct: program.goalBfPct,
          endDate,
          date,
          heightCm: settings.heightCm,
          sex: settings.sex,
          waist: { date: waistNow.date, cm: waistNow.cm },
          neckCm,
          hipCm,
          pace: pace ? { cmPerMonth: pace.waistCmPerMonth, days: pace.days } : null,
        })
      : null;

  const hold = settings.phaseHold;
  const holdUntil = hold && hold.programId === program.id && hold.until >= date ? hold.until : null;

  // Each limit must hold on the clean numbers several days running before it calls for the next phase.
  let fatCheck: LimitCheck | null = null;
  if (fat?.limit) {
    const limitCm = fat.limit.waistCm;
    const rising = program.type === 'bulk';
    const streakDays = streakThrough(date, (d) => {
      const w = cleanWaistOn(cleanWaists, d);
      return w !== null && (rising ? w.cm >= limitCm : w.cm <= limitCm);
    });
    fatCheck = { streakDays, status: limitStatus({ streakDays, arrival: fat.limit.arrival, enough: waistNow?.enough ?? false, holdUntil, date }) };
  }
  let goalCheck: LimitCheck | null = null;
  if (weight.goal) {
    const goalKg = weight.goal.weightKg;
    const rising = goalKg >= program.startWeightKg;
    const streakDays = streakThrough(date, (d) => {
      const kg = trendOn(cleanTrend, d);
      return kg !== null && (rising ? kg >= goalKg : kg <= goalKg);
    });
    goalCheck = { streakDays, status: limitStatus({ streakDays, arrival: weight.goal.current, enough: fresh, holdUntil, date }) };
  }

  const stop = firstStop(weight, fat, date);
  const moveOn: FirstStop | null =
    fatCheck?.status === 'confirmed'
      ? { what: 'fat', date: null, weightKg: fromKg }
      : goalCheck?.status === 'confirmed'
        ? { what: 'goal', date: null, weightKg: weight.goal?.weightKg ?? fromKg }
        : stop?.what === 'end'
          ? stop
          : null;

  return {
    program,
    weight,
    fat,
    fatMissing: fat ? null : !latestWaist ? 'waist' : !waistNow ? 'clean' : neckCm === null ? 'neck' : 'hip',
    stop,
    guard: {
      fat: fatCheck,
      goal: goalCheck,
      trendKg: fromKg,
      waist: waistNow,
      excludedWaist: latestWaist && latestWaistReasons.length > 0 ? { date: latestWaist.date, cm: latestWaist.cm, reasons: latestWaistReasons } : null,
      todayWeight: overview.weighIns.some((w) => w.date === date) ? exclusionOf(date, salt, unreliable) : [],
      todayUnreliable: unreliable.get(date) ?? [],
      holdUntil,
    },
    next: holdUntil === null && !planned ? nextPhase({ program, stop: moveOn, fat, weightKg: fromKg, date }) : null,
    plannedNext: planned ? { name: stepName(planned.step), startDate: planned.step.startDate, startsIn: planned.startsIn } : null,
    advance:
      planned && program.type === 'bulk' && holdUntil === null && fatCheck?.status === 'confirmed' && planned.startsIn > 1
        ? { name: stepName(planned.step), startDate: planned.step.startDate }
        : null,
    tdee: checkIns.find((c) => c.tdee !== null)?.tdee ?? null,
    judgedFrom: overview.judgedFrom,
  };
}
