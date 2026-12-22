import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { BowelState, WeighIn } from '../types';

import type { PerformanceComparison } from './creatine-performance';
import type { TdeeSource } from './surplus';
import { KCAL_PER_KG } from './tdee';

export interface CreatineTrial {
  id: number;
  startDate: IsoDate;
  /** The day it stopped; null while it runs. */
  endDate: IsoDate | null;
  /** Expenditure when it started: what food alone would do to body weight. */
  baselineTdee: number | null;
  baselineSource: TdeeSource | null;
}

/** Doses until the extra store is full, at 5 g a day without loading (+4.5% each). */
const FULL_AFTER_DOSES = 22;
const GAIN_PER_DOSE_PCT = 100 / FULL_AFTER_DOSES;
const LOST_PER_MISSED_DAY_PCT = 3;
export const SATURATED_PCT = 75;
export const MIN_ADHERENCE_PCT = 90;

export interface Saturation {
  pct: number;
  /** Day of the trial, the start being day 1. */
  dayNumber: number;
  takenToday: boolean;
  missedYesterday: boolean;
  dosesTaken: number;
  /** Doses over the days that are over, plus today once it's taken. */
  adherencePct: number;
  /** The first day at 75% or more. */
  saturatedOn: IsoDate | null;
}

/** The modelled saturation. Today isn't missed until it's over. */
export function saturationOf(trial: CreatineTrial, doses: ReadonlySet<IsoDate>, date: IsoDate): Saturation {
  const last = trial.endDate !== null && trial.endDate < date ? trial.endDate : date;
  let pct = 0;
  let dosesTaken = 0;
  let countedDays = 0;
  let saturatedOn: IsoDate | null = null;
  for (let d = trial.startDate; d <= last; d = addDays(d, 1)) {
    if (doses.has(d)) {
      pct = Math.min(100, pct + GAIN_PER_DOSE_PCT);
      dosesTaken++;
      countedDays++;
      if (saturatedOn === null && pct >= SATURATED_PCT) saturatedOn = d;
    } else if (d < date) {
      pct = Math.max(0, pct - LOST_PER_MISSED_DAY_PCT);
      countedDays++;
    }
  }
  const yesterday = addDays(date, -1);
  return {
    pct,
    dayNumber: daysBetween(trial.startDate, last) + 1,
    takenToday: doses.has(date),
    missedYesterday: last === date && yesterday >= trial.startDate && !doses.has(yesterday),
    dosesTaken,
    adherencePct: countedDays > 0 ? (dosesTaken / countedDays) * 100 : 100,
    saturatedOn,
  };
}

export interface WaistReading {
  date: IsoDate;
  cm: number;
  /** Before or after the bathroom; null is unknown. */
  bowel?: BowelState | null;
}

/** Tape error plus a little: more than this is a waist that grew. */
export const WAIST_STABLE_CM = 0.5;
const WAIST_BASELINE_MAX_AGE_DAYS = 21;
const WAIST_BASELINE_LATEST_DAY = 6;

export type WaistState = 'noBaseline' | 'noRecheck' | 'stable' | 'grew';

export interface WaistStatus {
  state: WaistState;
  baselineCm: number | null;
  latestCm: number | null;
  latestDate: IsoDate | null;
  changeCm: number | null;
}

/**
 * The waist against its value at the start: the latest reading up to 3 weeks
 * before, or else the first in the trial's first week, since water doesn't
 * widen the waist. `date`'s view only: later readings don't change earlier days.
 * A jump in one reading taken before the bathroom waits for another reading to
 * confirm it: until then the one before it stands.
 */
export function waistStatus(trial: CreatineTrial, waists: readonly WaistReading[], date: IsoDate): WaistStatus {
  const start = trial.startDate;
  const oldest = addDays(start, -WAIST_BASELINE_MAX_AGE_DAYS);
  const sorted = [...waists].filter((w) => w.date <= date).sort((a, b) => (a.date < b.date ? -1 : 1));
  const baseline =
    sorted.filter((w) => w.date >= oldest && w.date <= start).at(-1) ??
    sorted.find((w) => w.date > start && w.date <= addDays(start, WAIST_BASELINE_LATEST_DAY));
  if (!baseline) return { state: 'noBaseline', baselineCm: null, latestCm: null, latestDate: null, changeCm: null };

  const grew = (w: WaistReading) => w.cm - baseline.cm > WAIST_STABLE_CM + 1e-9;
  const later = sorted.filter((w) => w.date > baseline.date);
  const last = later.at(-1);
  const previous = later.at(-2);
  const unconfirmed = last !== undefined && last.bowel === 'before' && grew(last) && !(previous && grew(previous));
  const latest = unconfirmed ? previous : last;
  if (!latest) return { state: 'noRecheck', baselineCm: baseline.cm, latestCm: null, latestDate: baseline.date, changeCm: null };
  const changeCm = latest.cm - baseline.cm;
  return {
    state: grew(latest) ? 'grew' : 'stable',
    baselineCm: baseline.cm,
    latestCm: latest.cm,
    latestDate: latest.date,
    changeCm,
  };
}

/** The most water counted: more than this has to be something else. */
export const WATER_CAP_KG = 1.5;
const WATER_CLEAR_KG = 0.8;
const WATER_SLIGHT_KG = 0.3;
const BASELINE_DAYS = 14;
const MIN_BASELINE_WEIGH_INS = 5;
const WATER_WINDOW_DAYS = 7;
const MIN_WINDOW_WEIGH_INS = 3;
/**
 * How long the scale is read as water. Simulated with 1 kg of water, the TDEE
 * came out 243 kcal/day too low at day 28 with no protection. Learning for 14
 * days left −56 kcal if the water came in 2 weeks and −137 if it took 4; 28
 * days left −15 and −27. Without loading it can well take the 4 weeks.
 */
export const WATER_LEARNING_DAYS = 28;
/** Off creatine the water leaves about as slowly as it came, and that isn't fat loss either. */
const WATER_RELEASE_DAYS = 28;
const INCOMPLETE_FOOD_RATIO = 0.5;

const mean = (values: readonly number[]) => values.reduce((s, v) => s + v, 0) / values.length;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function meanBetween(values: ReadonlyMap<IsoDate, number>, from: IsoDate, to: IsoDate, min: number): number | null {
  const found: number[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const value = values.get(d);
    if (value !== undefined) found.push(value);
  }
  return found.length >= min ? mean(found) : null;
}

interface WaterModel {
  /** Each weigh-in minus what food explains since the baseline began. */
  unexplained: Map<IsoDate, number>;
  /** Its average over the 14 days before the trial. */
  base: number;
}

/**
 * Comparing weights alone would call every bulk water, so the food goes first:
 * eaten minus the expenditure at the start, at 7700 kcal/kg. What's left over
 * compared with before the trial can't be tissue, unless the food was under-logged.
 */
function waterModel(trial: CreatineTrial, weighIns: readonly WeighIn[], kcalByDate: ReadonlyMap<IsoDate, number>): WaterModel | null {
  const tdee = trial.baselineTdee;
  const last = weighIns.at(-1)?.date;
  if (tdee === null || !last) return null;

  const from = addDays(trial.startDate, -BASELINE_DAYS);
  const logged: number[] = [];
  for (let d = from; d <= last; d = addDays(d, 1)) {
    const kcal = kcalByDate.get(d);
    if (kcal !== undefined) logged.push(kcal);
  }
  const usual = logged.length > 0 ? median(logged) : tdee;

  const byDate = new Map(weighIns.map((w) => [w.date, w.weightKg]));
  const unexplained = new Map<IsoDate, number>();
  let explained = 0;
  for (let d = from; d <= last; d = addDays(d, 1)) {
    const weight = byDate.get(d);
    if (weight !== undefined) unexplained.set(d, weight - explained);
    const kcal = kcalByDate.get(d);
    // A missing or half-logged day counts as a usual one, never as 0.
    explained += ((kcal !== undefined && kcal >= usual * INCOMPLETE_FOOD_RATIO ? kcal : usual) - tdee) / KCAL_PER_KG;
  }
  const base = meanBetween(unexplained, from, addDays(trial.startDate, -1), MIN_BASELINE_WEIGH_INS);
  return base === null ? null : { unexplained, base };
}

const toWater = (excessKg: number) => Math.max(0, Math.min(WATER_CAP_KG, excessKg));

/**
 * The water in the weigh-ins per day, to take out of everything that reads
 * energy from the scale. It stays in after the learning days: the jump would
 * otherwise re-enter the 28-day TDEE window as tissue. Each day sees only that
 * day's data, so the past doesn't shift. A waist that grew cancels it from then
 * on, and the gain counts in full. No waist reading yet: counted, unconfirmed.
 */
export function waterByDate(
  trials: readonly CreatineTrial[],
  weighIns: readonly WeighIn[],
  kcalByDate: ReadonlyMap<IsoDate, number>,
  waists: readonly WaistReading[],
): Map<IsoDate, number> {
  const out = new Map<IsoDate, number>();
  const last = weighIns.at(-1)?.date;
  if (!last) return out;
  const add = (date: IsoDate, kg: number) => {
    if (kg > 0) out.set(date, (out.get(date) ?? 0) + kg);
  };

  for (const trial of trials) {
    const model = waterModel(trial, weighIns, kcalByDate);
    if (!model) continue;
    let learned = 0;
    let held = 0;
    for (let d = trial.startDate; d <= last; d = addDays(d, 1)) {
      if (trial.endDate !== null && d > trial.endDate) {
        const kg = held * (1 - daysBetween(trial.endDate, d) / WATER_RELEASE_DAYS);
        if (kg <= 0) break;
        add(d, kg);
        continue;
      }
      if (daysBetween(trial.startDate, d) < WATER_LEARNING_DAYS) {
        const seen = meanBetween(model.unexplained, addDays(d, -(WATER_WINDOW_DAYS - 1)), d, MIN_WINDOW_WEIGH_INS);
        if (seen !== null) learned = toWater(seen - model.base);
      }
      held = waistStatus(trial, waists, d).state === 'grew' ? 0 : learned;
      add(d, held);
    }
  }
  return out;
}

/** The water on `date` (its last known value). */
export function waterOn(water: ReadonlyMap<IsoDate, number>, weighIns: readonly WeighIn[], date: IsoDate): number {
  const lastWeighIn = [...weighIns].reverse().find((w) => w.date <= date);
  return lastWeighIn ? (water.get(lastWeighIn.date) ?? 0) : 0;
}

export interface WaterSplit {
  /** This week's average weight against the 14 days before the trial. */
  totalKg: number;
  waterKg: number;
  tissueKg: number;
}

export function waterSplit(trial: CreatineTrial, weighIns: readonly WeighIn[], waterKg: number, date: IsoDate): WaterSplit | null {
  const byDate = new Map(weighIns.map((w) => [w.date, w.weightKg]));
  const before = meanBetween(byDate, addDays(trial.startDate, -BASELINE_DAYS), addDays(trial.startDate, -1), MIN_BASELINE_WEIGH_INS);
  const now = meanBetween(byDate, addDays(date, -(WATER_WINDOW_DAYS - 1)), date, MIN_WINDOW_WEIGH_INS);
  if (before === null || now === null) return null;
  const totalKg = now - before;
  return { totalKg, waterKg, tissueKg: totalKg - waterKg };
}

export type WaterLevel = 'clear' | 'slight' | 'none';

export interface TrialWater {
  /** Days 15–28 against the 14 days before, beyond what food explains. */
  excessKg: number;
  level: WaterLevel;
  /** A waist reading from day 15 on exists to judge it by. */
  waistChecked: boolean;
  waistGrew: boolean;
}

/** The water criterion of the verdict: days 15–28. Null with too few weigh-ins then. */
export function trialWater(
  trial: CreatineTrial,
  weighIns: readonly WeighIn[],
  kcalByDate: ReadonlyMap<IsoDate, number>,
  waists: readonly WaistReading[],
  lastDay: IsoDate,
): TrialWater | null {
  const model = waterModel(trial, weighIns, kcalByDate);
  if (!model) return null;
  const from = addDays(trial.startDate, 14);
  const planned = addDays(trial.startDate, 27);
  const seen = meanBetween(model.unexplained, from, lastDay < planned ? lastDay : planned, MIN_BASELINE_WEIGH_INS);
  if (seen === null) return null;
  const excessKg = seen - model.base;
  const waist = waistStatus(trial, waists, lastDay < planned ? lastDay : planned);
  const waistGrew = waist.state === 'grew';
  const level: WaterLevel = waistGrew || excessKg < WATER_SLIGHT_KG ? 'none' : excessKg < WATER_CLEAR_KG ? 'slight' : 'clear';
  return {
    excessKg,
    level,
    waistChecked: waist.latestDate !== null && waist.latestDate >= from && waist.latestCm !== null,
    waistGrew,
  };
}

export type VerdictKind = 'responder' | 'partial' | 'nonResponder' | 'lowAdherence';
export type VerdictMissing = 'weight' | 'waist' | 'workouts';

export type CreatineVerdict =
  | { state: 'waiting'; daysLeft: number }
  | { state: 'missing'; missing: VerdictMissing[] }
  | { state: 'ready'; kind: VerdictKind; final: boolean };

const VERDICT_AFTER_DAYS = 21;
const FINAL_AFTER_DAYS = 28;

export interface VerdictInput {
  dayNumber: number;
  ended: boolean;
  adherencePct: number;
  saturatedOn: IsoDate | null;
  water: TrialWater | null;
  performance: PerformanceComparison | null;
}

/**
 * After day 21: strong needs both clear water and better training; none needs
 * neither, and 90% adherence, or the trial itself failed rather than the
 * creatine. Anything else is in between. Missing data is named, never guessed.
 */
export function creatineVerdict(input: VerdictInput): CreatineVerdict {
  const { dayNumber, ended, adherencePct, saturatedOn, water, performance } = input;
  if (dayNumber <= VERDICT_AFTER_DAYS) return { state: 'waiting', daysLeft: VERDICT_AFTER_DAYS + 1 - dayNumber };
  const final = ended || dayNumber > FINAL_AFTER_DAYS;
  // 75% never reached: nothing to compare, and that takes under 90% adherence.
  if (saturatedOn === null) return { state: 'ready', kind: 'lowAdherence', final };

  const missing: VerdictMissing[] = [];
  if (!water) missing.push('weight');
  else if (!water.waistChecked) missing.push('waist');
  if (!performance?.enough) missing.push('workouts');
  if (!water || !performance || missing.length > 0) return { state: 'missing', missing };

  if (water.level === 'clear' && performance.improved) return { state: 'ready', kind: 'responder', final };
  if (water.level === 'none' && !performance.improved) {
    return { state: 'ready', kind: adherencePct >= MIN_ADHERENCE_PCT ? 'nonResponder' : 'lowAdherence', final };
  }
  return { state: 'ready', kind: 'partial', final };
}
