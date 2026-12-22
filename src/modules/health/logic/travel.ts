/** Travelling: no calorie counting, only these two targets. */
export const TRAVEL = {
  /** A little above the everyday floor of 1.6 g/kg: food is guessed, protein shouldn't be. */
  proteinGPerKg: 1.8,
  /** At least this many steps, or the usual count of the weeks before the trip if higher. */
  stepsFloor: 7000,
  stepsLookbackDays: 28,
  stepsRound: 500,
} as const;

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

/** The day's protein (rounded to 10 g) and steps (the usual of the 4 weeks before the trip, rounded to 500, never under 7,000). */
export function travelTargets(weightKg: number, stepsBefore: readonly number[]): { proteinG: number; steps: number } {
  const usual = stepsBefore.length > 0 ? Math.round(median(stepsBefore) / TRAVEL.stepsRound) * TRAVEL.stepsRound : 0;
  return {
    proteinG: Math.round((weightKg * TRAVEL.proteinGPerKg) / 10) * 10,
    steps: Math.max(TRAVEL.stepsFloor, usual),
  };
}
