/** The day's water, built up from the body, the walking, the training and creatine. */
export const HYDRATION = {
  /** Per kg of trend weight. */
  baseMlPerKg: 35,
  /** Walking counts from here. */
  stepsFrom: 5000,
  mlPer1000Steps: 60,
  /** Per hour of lifting. */
  mlPerWorkoutHour: 500,
  /** Creatine pulls water into the muscle. */
  creatineMl: 600,
  /** Above this, a word about salt and water going together. */
  highSodiumMg: 3500,
} as const;

export interface HydrationInput {
  weightKg: number;
  /** Steps so far today; null when none came in. */
  steps: number | null;
  /** Today's lifting, minutes; null on a rest day. */
  workoutMin: number | null;
  /** The minutes are the usual session's, not yet the imported one. */
  workoutEstimated: boolean;
  creatine: boolean;
  /** Sodium so far today, mg. */
  sodiumMg: number | null;
}

export interface Hydration {
  /** The day's target, ml. */
  totalMl: number;
  baseMl: number;
  stepsMl: number;
  workoutMl: number;
  creatineMl: number;
  workoutEstimated: boolean;
  highSodium: boolean;
}

export function hydration(input: HydrationInput): Hydration {
  const baseMl = input.weightKg * HYDRATION.baseMlPerKg;
  const stepsMl = (Math.max(0, (input.steps ?? 0) - HYDRATION.stepsFrom) / 1000) * HYDRATION.mlPer1000Steps;
  const workoutMl = ((input.workoutMin ?? 0) / 60) * HYDRATION.mlPerWorkoutHour;
  const creatineMl = input.creatine ? HYDRATION.creatineMl : 0;
  return {
    totalMl: baseMl + stepsMl + workoutMl + creatineMl,
    baseMl,
    stepsMl,
    workoutMl,
    creatineMl,
    workoutEstimated: input.workoutMin !== null && input.workoutEstimated,
    highSodium: (input.sodiumMg ?? 0) > HYDRATION.highSodiumMg,
  };
}

/** 4137 ml → 4.1 (litres, one decimal). */
export const litres = (ml: number): number => Math.round(ml / 100) / 10;
