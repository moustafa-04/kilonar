import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadPlannedWorkout } from '@/core/modules/active-modules';
import { loadFeatures } from '@/core/settings/core-settings';

import { type Hydration, hydration } from './logic/hydration';
import { listCreatineTrials } from './repo/creatine-repo';
import { latestWeightOnOrBefore } from './repo/daily-log-repo';
import { healthSettings } from './settings';
import { ACTIVITY_DAY, DAILY_LOG } from './tables';

/** A training day without a usual length on record counts an hour. */
const DEFAULT_WORKOUT_MIN = 60;

export interface HydrationOverview {
  hydration: Hydration;
  weightKg: number;
  steps: number | null;
  /** Today's training minutes, or null on a rest day. */
  workoutMin: number | null;
  /** The gym is part of their app; without it there is no training to count. */
  gym: boolean;
  /** Taking creatine; null while that part of the app is off. */
  creatine: boolean | null;
  /** Creatine follows the running trial unless set by hand. */
  creatineAuto: boolean;
}

/** The day's water from the latest weight, today's steps so far, today's training and creatine; null without a weight. */
export async function loadHydration(db: Db, date: IsoDate): Promise<HydrationOverview | null> {
  const [features, weightKg, settings, plan, trials, today, activity] = await Promise.all([
    loadFeatures(db),
    latestWeightOnOrBefore(db, date),
    healthSettings.load(db),
    loadPlannedWorkout(db, date),
    listCreatineTrials(db),
    db.first<{ sodium_mg: number | null }>(`SELECT sodium_mg FROM ${DAILY_LOG} WHERE date = ?`, [date]),
    db.first<{ steps: number | null }>(`SELECT steps FROM ${ACTIVITY_DAY} WHERE date = ?`, [date]),
  ]);
  if (weightKg === null) return null;

  const gym = features.includes('gym');
  // The pre-gym card's choice for today wins over the schedule.
  const choice = settings.preGymChoice?.date === date ? settings.preGymChoice.focus : null;
  const training = gym && (choice === null ? (plan?.trainingDay ?? false) : choice !== 'rest');
  const workoutMin = training ? (plan?.minutes ?? DEFAULT_WORKOUT_MIN) : null;
  const trial = trials.at(-1);
  const trialRunning = trial !== undefined && trial.startDate <= date && (trial.endDate === null || trial.endDate >= date);
  const creatine = features.includes('creatine') ? (settings.creatineWater ?? trialRunning) : null;
  const steps = activity?.steps ?? null;

  return {
    hydration: hydration({
      weightKg,
      steps,
      workoutMin,
      workoutEstimated: !(plan?.done ?? false),
      creatine: creatine ?? false,
      sodiumMg: today?.sodium_mg ?? null,
    }),
    weightKg,
    steps,
    workoutMin,
    gym,
    creatine,
    creatineAuto: settings.creatineWater === null,
  };
}
