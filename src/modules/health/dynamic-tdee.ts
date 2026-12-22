import { addDays, daysBetween, type IsoDate, monthOf, startOfWeek, weekdayOf } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadWorkoutsKnownThrough, loadWorkoutWindows } from '@/core/modules/active-modules';

import { navyBodyFatPct, tapeOf } from './logic/body-fat';
import { type CalibrationCountdown, calibrationCountdown } from './logic/calibration-countdown';
import {
  calibrationFactor,
  type CalibrationState,
  type DayEnergy,
  dayEnergy,
  declaredTraining,
  driftCalibration,
  INITIAL_CALIBRATION,
  MAX_ESTIMATED_DAYS,
  typicalTraining,
  updateCalibration,
  workoutsByDay,
} from './logic/energy-model';
import { programOn } from './logic/program';
import { estimateTdee, settledFrom, type TdeeEstimate } from './logic/tdee';
import { trendOn } from './logic/trend';
import { listDailyKcal } from './repo/daily-log-repo';
import { listMeasurements } from './repo/measurements-repo';
import { healthSettings } from './settings';
import { ACTIVITY_DAY, WORKOUT_HR } from './tables';
import { loadWeightOverview } from './weight-overview';

export interface DynamicDay extends DayEnergy {
  /** raw × calibration factor (× 1 before calibration); null when the day isn't measurable. */
  tdee: number | null;
}

/** This week's step in the calibration: where the factor was, what the scale said, where it is now. */
export interface CalibrationStep {
  previous: number;
  observed: number;
  factor: number;
}

export interface DynamicTdee {
  /** Complete days, oldest first, ending the day before `date`. */
  days: DynamicDay[];
  /** null until the first week with enough clean data. */
  factor: number | null;
  /** Set when this week's data moved the factor; null when it held. */
  step: CalibrationStep | null;
  /** When the first calibration comes; null once there is one. */
  countdown: CalibrationCountdown | null;
  /** The energy-balance estimate the model is calibrated against. */
  adaptive: TdeeEstimate | null;
  /** Average of the last 7 measurable days (calibrated): the number to plan with. */
  avg7: number | null;
  /** The same from the formulas alone, before calibration exists; null with only a few days of steps. */
  modelAvg7: number | null;
  /** Latest BMR, for a sanity floor. */
  bmr: number | null;
  age: number;
}

const WINDOW_DAYS = 28;
/** Steps from before the first weigh-in still say how much the person moves: read at its weight, this far back. */
const BEFORE_FIRST_WEIGH_IN_DAYS = 28;
/** Fewer days than this don't make a usual week. */
const MIN_MODEL_DAYS = 4;
/** The calibration is replayed from this many weekly check-ins back. */
const LEARNING_WEEKS = 16;
/** Each of those weeks reads up to 28 days of food, ending up to 14 days before it. */
const LOAD_DAYS = LEARNING_WEEKS * 7 + WINDOW_DAYS + 14;

/**
 * Per-day expenditure for the 28 days before `date`, from weight, steps,
 * workouts and food. The personal factor is learned week by week: replaying
 * the weeks from the data (nothing is stored) keeps it consistent when an old
 * day gets corrected, and it stays the same through the week, like the plan.
 */
export async function loadDynamicTdee(db: Db, date: IsoDate): Promise<DynamicTdee> {
  const end = addDays(date, -1);
  const shownFrom = addDays(end, -(WINDOW_DAYS - 1));
  const start = addDays(date, -LOAD_DAYS);
  const [weight, settings, kcalByDate, measurements, activity, windows, hrRows, knownThrough] = await Promise.all([
    loadWeightOverview(db, end),
    healthSettings.load(db),
    listDailyKcal(db),
    listMeasurements(db),
    db.all<{ date: string; steps: number | null }>(`SELECT date, steps FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`, [
      start,
      end,
    ]),
    loadWorkoutWindows(db, start, end),
    db.all<{ start: string; avg_hr: number | null }>(`SELECT start, avg_hr FROM ${WORKOUT_HR} WHERE date >= ?`, [start]),
    loadWorkoutsKnownThrough(db),
  ]);

  const age = monthOf(date).year - settings.birthYear;
  const profile = { sex: settings.sex, age, heightCm: settings.heightCm };
  const stepsByDate = new Map(activity.map((a) => [a.date, a.steps]));
  const hrByStart = new Map(hrRows.map((r) => [r.start, r.avg_hr]));
  const workouts = workoutsByDay(windows.map((w) => ({ ...w, avgHr: hrByStart.get(w.start) ?? null })));
  const usual = knownThrough === null ? null : typicalTraining(workouts, knownThrough);
  const declared = declaredTraining(settings.trainingDaysPerWeek);
  const firstWorkout = windows.reduce<IsoDate | null>((first, w) => (first === null || w.date < first ? w.date : first), null);
  const firstWeighIn = weight.weighIns[0];
  const weightOn = (d: IsoDate) =>
    trendOn(weight.trend, d) ??
    (firstWeighIn && daysBetween(d, firstWeighIn.date) <= BEFORE_FIRST_WEIGH_IN_DAYS ? firstWeighIn.weightKg : null);
  const bodyFat = measurements.flatMap((m) => {
    const pct = navyBodyFatPct({ sex: settings.sex, heightCm: settings.heightCm, ...tapeOf(m) });
    return pct === null ? [] : [{ date: m.date, pct }];
  });
  const logged = [...kcalByDate.values()].slice(-28);
  const typicalIntake = logged.length > 0 ? logged.reduce((s, k) => s + k, 0) / logged.length : null;

  const raw: DayEnergy[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const weightKg = weightOn(d);
    if (weightKg === null) continue;
    // Days after the last import: the usual schedule until the real workouts come in.
    const afterImport =
      usual !== null && knownThrough !== null && d > knownThrough && daysBetween(knownThrough, d) <= MAX_ESTIMATED_DAYS;
    // Before the first workout ever logged: the training days given in the settings.
    const beforeLog = firstWorkout === null || d < firstWorkout;
    const exerciseSource = afterImport ? 'usual' : beforeLog && declared.length > 0 ? 'declared' : 'logged';
    raw.push(
      dayEnergy({
        date: d,
        weightKg,
        profile,
        bodyFatPct: bodyFat.filter((b) => b.date <= d).at(-1)?.pct ?? null,
        steps: stepsByDate.get(d) ?? null,
        workouts:
          exerciseSource === 'usual'
            ? usual?.weekdays.has(weekdayOf(d))
              ? [usual.session]
              : []
            : exerciseSource === 'declared'
              ? declared
              : (workouts.get(d) ?? []),
        exerciseSource,
        intakeKcal: kcalByDate.get(d) ?? null,
        typicalIntakeKcal: typicalIntake,
      }),
    );
  }

  // One measurement per weekly check-in, each moving the factor by what it deserves.
  let state: CalibrationState = INITIAL_CALIBRATION;
  let adaptive: TdeeEstimate | null = null;
  let step: CalibrationStep | null = null;
  const thisWeek = startOfWeek(date, weight.weekStartDay);
  for (let week = addDays(thisWeek, -7 * (LEARNING_WEEKS - 1)); week <= thisWeek; week = addDays(week, 7)) {
    const weekEnd = addDays(week, -1);
    adaptive = estimateTdee(kcalByDate, weight.energyTrend, weekEnd, {
      notBefore: settledFrom(programOn(weight.programs, weekEnd)?.startDate),
      alpha: settings.trendAlpha,
    });
    const same = adaptive
      ? raw.filter((d) => adaptive !== null && d.date >= adaptive.startDate && d.date <= adaptive.endDate)
      : [];
    const observed = calibrationFactor(adaptive?.tdee ?? null, same);
    if (observed !== null && adaptive?.tdee != null && adaptive.marginKcal !== null) {
      const previous = state.factor;
      state = updateCalibration(state, observed, adaptive.marginKcal / adaptive.tdee);
      step = week === thisWeek ? { previous, observed, factor: state.factor } : null;
    } else {
      state = driftCalibration(state);
      step = null;
    }
  }

  const factor = state.updates > 0 ? state.factor : null;
  const shown = raw.filter((d) => d.date >= shownFrom);
  const days = shown.map((d) => ({ ...d, tdee: d.raw === null ? null : d.raw * (factor ?? 1) }));
  const last7 = days
    .map((d) => d.tdee)
    .filter((t): t is number => t !== null)
    .slice(-7);
  const average = (list: readonly number[]) => (list.length > 0 ? list.reduce((s, t) => s + t, 0) / list.length : null);
  const modelled = shown
    .map((d) => d.raw)
    .filter((r): r is number => r !== null)
    .slice(-7);

  return {
    days,
    factor,
    step,
    countdown:
      factor !== null
        ? null
        : calibrationCountdown({
            date,
            kcalByDate,
            trend: weight.energyTrend,
            stepDays: new Set(activity.flatMap((a) => (a.steps === null ? [] : [a.date]))),
            notBefore: (weekEnd) => settledFrom(programOn(weight.programs, weekEnd)?.startDate),
            alpha: settings.trendAlpha,
            weekStartDay: weight.weekStartDay,
          }),
    adaptive,
    avg7: factor !== null ? average(last7) : null,
    modelAvg7: modelled.length >= MIN_MODEL_DAYS ? average(modelled) : null,
    bmr: raw.at(-1)?.bmr ?? null,
    age,
  };
}
