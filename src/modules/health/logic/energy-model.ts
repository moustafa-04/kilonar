import { addDays, type IsoDate, weekdayOf, type Weekday } from '@/core/dates';

import type { Sex } from '../settings';

/**
 * Bottom-up daily energy: BMR + walking (steps) + workouts (heart rate
 * during each workout) + digestion, later scaled by a personal
 * calibration factor so it agrees with what the scale actually shows.
 */

export interface Profile {
  sex: Sex;
  age: number;
  heightCm: number;
}

/** Mifflin-St Jeor resting energy, kcal/day. */
export function bmrMifflin(weightKg: number, p: Profile): number {
  return 10 * weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
}

/** Katch-McArdle resting energy from lean mass, kcal/day: better for trained people once body fat is known. */
export function bmrKatch(weightKg: number, bodyFatPct: number): number {
  return 370 + 21.6 * weightKg * (1 - bodyFatPct / 100);
}

/** Energy of walking above rest: ~0.0005 kcal per step per kg (≈ 38 kcal per 1,000 steps at 76 kg). */
export const STEP_KCAL_PER_KG = 0.0005;

export function stepsKcal(steps: number, weightKg: number): number {
  return steps * STEP_KCAL_PER_KG * weightKg;
}

/** Keytel et al. (2005): gross kcal/min from heart rate, weight and age. */
export function keytelKcalPerMin(hr: number, weightKg: number, age: number, sex: Sex): number {
  const kj =
    sex === 'male'
      ? -55.0969 + 0.6309 * hr + 0.1988 * weightKg + 0.2017 * age
      : -20.4022 + 0.4472 * hr - 0.1263 * weightKg + 0.074 * age;
  return kj / 4.184;
}

/** Typical MET of a resistance-training session, used when no heart rate was recorded. */
export const RESISTANCE_MET = 5;
/**
 * The most a lifting session is credited. Keytel was built on steady cardio;
 * in lifting the heart rate climbs from strain without matching oxygen use,
 * so at 120 bpm it reads about 8 MET where vigorous lifting is about 6.
 */
export const MAX_RESISTANCE_MET = 6;
/** Walking between stations: the gym's steps are also in the day's total. */
export const GYM_STEPS_PER_MIN = 20;
/** A longer "workout" is one that was never ended in the log. */
export const MAX_WORKOUT_MIN = 180;
/** A training day's length while no workout is logged. */
const DECLARED_WORKOUT_MIN = 60;

export interface WorkoutInput {
  minutes: number;
  avgHr: number | null;
}

/**
 * The training days given in the settings, for as long as no workout is
 * logged: an even share of them every day, since nothing says which days.
 */
export function declaredTraining(daysPerWeek: number): WorkoutInput[] {
  return daysPerWeek > 0 ? [{ minutes: (DECLARED_WORKOUT_MIN * Math.min(7, daysPerWeek)) / 7, avgHr: null }] : [];
}

/** A workout's energy above rest. Heart rate when the band recorded it, else duration × MET. */
export function workoutNetKcal(
  w: WorkoutInput,
  weightKg: number,
  p: Profile,
  bmr: number,
): { kcal: number; method: 'heartRate' | 'duration' } {
  const restPerMin = bmr / 1440;
  if (w.avgHr !== null) {
    const gross = keytelKcalPerMin(w.avgHr, weightKg, p.age, p.sex);
    const ceiling = ((MAX_RESISTANCE_MET - 1) * weightKg * w.minutes) / 60;
    return { kcal: Math.min(ceiling, Math.max(0, gross - restPerMin) * w.minutes), method: 'heartRate' };
  }
  return { kcal: ((RESISTANCE_MET - 1) * weightKg * w.minutes) / 60, method: 'duration' };
}

/**
 * Per-day workout inputs from their time spans, counting every minute once:
 * an overlap with the previous workout is cut, and a forgotten-to-finish
 * session stops at 3 hours.
 */
export function workoutsByDay(
  windows: readonly { date: IsoDate; start: string; end: string; avgHr: number | null }[],
): Map<IsoDate, WorkoutInput[]> {
  const byDate = new Map<IsoDate, WorkoutInput[]>();
  let covered = -Infinity;
  for (const w of [...windows].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const start = Math.max(Date.parse(w.start), covered);
    const end = Math.min(Date.parse(w.end), Date.parse(w.start) + MAX_WORKOUT_MIN * 60_000);
    if (end <= start) continue;
    covered = end;
    const list = byDate.get(w.date) ?? [];
    list.push({ minutes: (end - start) / 60_000, avgHr: w.avgHr });
    byDate.set(w.date, list);
  }
  return byDate;
}

/** A day after the last import is filled from the usual schedule for at most this long; later it counts as rest. */
export const MAX_ESTIMATED_DAYS = 14;
/** The schedule is read from this many weeks before the last import. */
const SCHEDULE_WEEKS = 4;

export interface TypicalTraining {
  /** Weekdays trained in at least half of the last 4 weeks. */
  weekdays: ReadonlySet<Weekday>;
  /** A usual training day: median minutes and median heart rate (null when most days had none). */
  session: WorkoutInput;
}

const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? null) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

/**
 * The usual training from the 4 weeks up to the last import: which weekdays
 * and what a day's training is like. Days after the import use it until the
 * real workouts come in, so a week not yet exported doesn't read as rest.
 * Medians keep one long session or one pre-workout day from setting the norm.
 */
export function typicalTraining(workouts: ReadonlyMap<IsoDate, readonly WorkoutInput[]>, knownThrough: IsoDate): TypicalTraining | null {
  const from = addDays(knownThrough, -(SCHEDULE_WEEKS * 7 - 1));
  const days = [...workouts].filter(([date, list]) => date >= from && date <= knownThrough && list.length > 0);
  if (days.length === 0) return null;
  const perWeekday = new Map<Weekday, number>();
  for (const [date] of days) perWeekday.set(weekdayOf(date), (perWeekday.get(weekdayOf(date)) ?? 0) + 1);
  const weekdays = new Set([...perWeekday].filter(([, n]) => n >= SCHEDULE_WEEKS / 2).map(([weekday]) => weekday));

  const minutes = days.map(([, list]) => list.reduce((sum, w) => sum + w.minutes, 0));
  const heartRates = days.flatMap(([, list]) => {
    const measured = list.filter((w) => w.avgHr !== null);
    const mins = measured.reduce((sum, w) => sum + w.minutes, 0);
    return mins > 0 ? [measured.reduce((sum, w) => sum + (w.avgHr ?? 0) * w.minutes, 0) / mins] : [];
  });
  return {
    weekdays,
    session: {
      minutes: median(minutes) ?? 0,
      avgHr: heartRates.length * 2 >= days.length ? median(heartRates) : null,
    },
  };
}

/** Thermic effect of food: ~10% of what was eaten. */
export const TEF_RATIO = 0.1;

/** What a day's workouts stand on: the log, the usual schedule after the last import, or the training days given in the settings. */
export type ExerciseSource = 'logged' | 'usual' | 'declared';

export interface DayEnergy {
  date: IsoDate;
  weightKg: number;
  bmr: number;
  bmrMethod: 'mifflin' | 'katch';
  steps: number | null;
  /** Walking energy; null when the day has no step data. */
  neat: number | null;
  exercise: number;
  workouts: number;
  exerciseSource: ExerciseSource;
  /** Workouts measured from heart rate (the rest from duration). */
  workoutsWithHr: number;
  tef: number;
  /** Sum of the parts before calibration; null without step data (the day isn't measurable). */
  raw: number | null;
}

export function dayEnergy(input: {
  date: IsoDate;
  weightKg: number;
  profile: Profile;
  bodyFatPct: number | null;
  steps: number | null;
  workouts: readonly WorkoutInput[];
  /** Left out: they come from the log. */
  exerciseSource?: ExerciseSource;
  /** Logged calories, or null; then `typicalIntakeKcal` is used for digestion, and with no food ever logged, eating as much as is burned. */
  intakeKcal: number | null;
  typicalIntakeKcal: number | null;
}): DayEnergy {
  const { weightKg, profile } = input;
  const katch = input.bodyFatPct !== null;
  const bmr = katch ? bmrKatch(weightKg, input.bodyFatPct ?? 0) : bmrMifflin(weightKg, profile);
  // The steps taken during a workout are already in its energy, so they don't count again as walking.
  const workoutSteps = input.workouts.reduce((sum, w) => sum + w.minutes * GYM_STEPS_PER_MIN, 0);
  const neat = input.steps === null ? null : stepsKcal(Math.max(0, input.steps - workoutSteps), weightKg);
  const burns = input.workouts.map((w) => workoutNetKcal(w, weightKg, profile, bmr));
  const exercise = burns.reduce((sum, b) => sum + b.kcal, 0);
  const burned = bmr + (neat ?? 0) + exercise;
  const intakeKcal = input.intakeKcal ?? input.typicalIntakeKcal ?? burned / (1 - TEF_RATIO);
  const tef = TEF_RATIO * intakeKcal;

  return {
    date: input.date,
    weightKg,
    bmr,
    bmrMethod: katch ? 'katch' : 'mifflin',
    steps: input.steps,
    neat,
    exercise,
    workouts: burns.length,
    exerciseSource: input.exerciseSource ?? 'logged',
    workoutsWithHr: burns.filter((b) => b.method === 'heartRate').length,
    tef,
    raw: neat === null ? null : burned + tef,
  };
}

export const MIN_CALIBRATION_DAYS = 14;

/**
 * Personal correction: formulas are typically off by ±10% for a given
 * person. Over the same days, energy balance (intake vs trend weight) gives
 * the true average expenditure; the ratio scales every day's estimate.
 * Null until there are `minDays` measurable days; clamped to [0.8, 1.2].
 */
export function calibrationFactor(
  adaptiveTdee: number | null,
  days: readonly Pick<DayEnergy, 'raw'>[],
  minDays = MIN_CALIBRATION_DAYS,
): number | null {
  const raws = days.map((d) => d.raw).filter((r): r is number => r !== null);
  if (adaptiveTdee === null || raws.length < minDays) return null;
  const mean = raws.reduce((sum, r) => sum + r, 0) / raws.length;
  return Math.min(1.2, Math.max(0.8, adaptiveTdee / mean));
}

/** What the calibration has learned so far: the factor and how unsure it still is (variance). */
export interface CalibrationState {
  factor: number;
  variance: number;
  /** Weeks with a usable measurement. */
  updates: number;
}

/** Before any data: the formulas, which are typically off by ±10% for a given person. */
export const INITIAL_CALIBRATION: CalibrationState = { factor: 1, variance: 0.1 ** 2, updates: 0 };
/** A real change in expenditure per week (adaptation, more muscle): 1.5%. */
const WEEKLY_DRIFT_VARIANCE = 0.015 ** 2;
/** Weekly measurements share 3/4 of their days, so each is worth far less than it looks. */
const OVERLAPPING_WINDOWS = 4;

/** The week passes with nothing usable to measure: keep the factor, a little less sure of it. */
export function driftCalibration(state: CalibrationState): CalibrationState {
  return { ...state, variance: state.variance + WEEKLY_DRIFT_VARIANCE };
}

/**
 * Moves the factor toward this week's measurement, by as much as the
 * measurement deserves: a noisy one or a settled factor moves it little, a
 * clean one against a young factor moves it a lot.
 * @param relativeError the measurement's typical error, as a fraction (0.03 = ±3%)
 */
export function updateCalibration(state: CalibrationState, observed: number, relativeError: number): CalibrationState {
  const prior = state.variance + WEEKLY_DRIFT_VARIANCE;
  const noise = relativeError ** 2 * OVERLAPPING_WINDOWS;
  const gain = prior / (prior + noise);
  return { factor: state.factor + gain * (observed - state.factor), variance: (1 - gain) * prior, updates: state.updates + 1 };
}
