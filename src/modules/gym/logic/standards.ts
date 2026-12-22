import type { DumbbellLogging } from '../settings';

/**
 * Approximate strength levels per exercise, as an estimated 1RM relative to
 * body weight. Built in, so they work offline.
 *
 * The barbell lifts follow the conservative coaching tables (Kilgore /
 * Rippetoe style), which sit well below sites built from self-reported
 * lifts. Dumbbell, cable and machine numbers are rough estimates scaled
 * from those: machines differ in leverage and stack weights from gym to
 * gym, so a level there is a hint, not a measurement.
 *
 * Ratios are for an adult man of REFERENCE_KG. Other body weights scale
 * allometrically (strength grows with weight^0.67, not linearly), so
 * heavier lifters need a lower ratio for the same level.
 */

export const LEVELS = ['beginner', 'novice', 'intermediate', 'advanced', 'elite'] as const;
export type Level = (typeof LEVELS)[number];

/** e1RM ÷ body weight at the start of each level, for a man of REFERENCE_KG. */
type Ratios = readonly [number, number, number, number, number];

export interface Standard {
  ratios: Ratios;
  /** The ratios are for one hand (dumbbells, one-arm cables). */
  perHand: boolean;
  /** Two dumbbells at once: logged as one of them or as both together, see comparableKg. */
  pair: boolean;
  /** Machines and cables: the level is only a rough hint. */
  approximate: boolean;
}

const REFERENCE_KG = 80;
const ALLOMETRIC_EXPONENT = 0.67;
/** Women's standards as a share of men's; a coarse average across lifts. */
const FEMALE_FACTOR = 0.65;

const barbell = (...ratios: Ratios): Standard => ({ ratios, perHand: false, pair: false, approximate: false });
/** Both hands at once. */
const dumbbell = (...ratios: Ratios): Standard => ({ ratios, perHand: true, pair: true, approximate: false });
/** One dumbbell at a time (e.g. a one-arm row): the logged weight is that dumbbell. */
const singleDumbbell = (...ratios: Ratios): Standard => ({ ratios, perHand: true, pair: false, approximate: false });
const machine = (...ratios: Ratios): Standard => ({ ratios, perHand: false, pair: false, approximate: true });
const oneArm = (...ratios: Ratios): Standard => ({ ratios, perHand: true, pair: false, approximate: true });

/** The weight the standard is about: per hand, whichever way two dumbbells are logged. */
export const comparableKg = (standard: Standard, loggedKg: number, dumbbells: DumbbellLogging) =>
  standard.pair && dumbbells === 'both' ? loggedKg / 2 : loggedKg;

/** By the catalog's names; anything else falls back to the patterns below. */
const BY_NAME: Record<string, Standard> = {
  'Bench Press (Barbell)': barbell(0.7, 0.85, 1.0, 1.25, 1.6),
  'Bench Press (Smith Machine)': machine(0.75, 0.9, 1.05, 1.3, 1.65),
  'Incline Bench Press (Smith Machine)': machine(0.6, 0.75, 0.9, 1.1, 1.4),
  'Incline Bench Press (Dumbbell)': dumbbell(0.2, 0.28, 0.36, 0.46, 0.58),
  'Squat (Barbell)': barbell(0.8, 1.0, 1.25, 1.6, 2.0),
  'Deadlift (Barbell)': barbell(1.0, 1.25, 1.5, 1.9, 2.4),
  'Romanian Deadlift (Barbell)': barbell(0.75, 0.95, 1.2, 1.5, 1.9),
  'Romanian Deadlift (Dumbbell)': dumbbell(0.3, 0.4, 0.52, 0.66, 0.82),
  'Bicep Curl (Barbell)': barbell(0.3, 0.42, 0.55, 0.72, 0.9),
  'Preacher Curl (Barbell)': barbell(0.25, 0.36, 0.48, 0.62, 0.78),
  'Hammer Curl (Dumbbell)': dumbbell(0.12, 0.17, 0.23, 0.3, 0.38),
  'Seated Incline Curl (Dumbbell)': dumbbell(0.09, 0.13, 0.18, 0.24, 0.3),
  'Cross Body Hammer Curl': dumbbell(0.12, 0.17, 0.23, 0.3, 0.38),
  'Lateral Raise (Dumbbell)': dumbbell(0.06, 0.09, 0.13, 0.17, 0.22),
  'Dumbbell Row': singleDumbbell(0.25, 0.38, 0.5, 0.65, 0.82),
  'Seated Palms Up Wrist Curl': dumbbell(0.1, 0.15, 0.21, 0.28, 0.36),
  'Lat Pulldown (Cable)': machine(0.55, 0.72, 0.9, 1.12, 1.38),
  'Seated Row (Machine)': machine(0.55, 0.72, 0.92, 1.15, 1.42),
  'Chest Press (Machine)': machine(0.6, 0.8, 1.02, 1.3, 1.62),
  'Chest Fly (Machine)': machine(0.3, 0.45, 0.62, 0.82, 1.05),
  'Seated Shoulder Press (Machine)': machine(0.4, 0.55, 0.72, 0.92, 1.15),
  'Leg Press (Machine)': machine(1.3, 1.8, 2.4, 3.1, 3.9),
  'Leg Extension (Machine)': machine(0.5, 0.72, 0.95, 1.22, 1.52),
  'Seated Leg Curl (Machine)': machine(0.38, 0.52, 0.68, 0.88, 1.1),
  'Seated Calf Raise': machine(0.45, 0.7, 1.0, 1.35, 1.75),
  'Back Extension (Machine)': machine(0.45, 0.65, 0.88, 1.15, 1.45),
  'Crunch (Machine)': machine(0.35, 0.52, 0.72, 0.95, 1.2),
  'Cable Crunch': machine(0.4, 0.6, 0.82, 1.05, 1.32),
  'Rear Delt Reverse Fly (Machine)': machine(0.22, 0.34, 0.48, 0.64, 0.82),
  'Lateral Raise (Cable)': oneArm(0.05, 0.08, 0.11, 0.15, 0.19),
  'Face Pull': machine(0.22, 0.33, 0.45, 0.6, 0.76),
  'Triceps Rope Pushdown': machine(0.25, 0.36, 0.5, 0.66, 0.84),
  'Triceps Pushdown': machine(0.28, 0.4, 0.55, 0.72, 0.92),
  'Overhead Triceps Extension (Cable)': machine(0.2, 0.3, 0.42, 0.56, 0.72),
  'Bicep Curl (Cable)': machine(0.25, 0.36, 0.48, 0.63, 0.8),
  'Rope Cable Curl': machine(0.25, 0.36, 0.48, 0.63, 0.8),
};

// Order matters: specific names before the general ones they contain.
const BY_PATTERN: readonly [RegExp, Standard][] = [
  [/^incline bench press \(barbell\)/i, barbell(0.6, 0.75, 0.88, 1.1, 1.4)],
  [/^(overhead|shoulder|military) press \(barbell\)/i, barbell(0.45, 0.55, 0.68, 0.85, 1.05)],
  [/^shoulder press \(dumbbell\)|^seated shoulder press \(dumbbell\)/i, dumbbell(0.18, 0.25, 0.33, 0.42, 0.53)],
  [/^front squat/i, barbell(0.65, 0.85, 1.05, 1.35, 1.7)],
  [/^hip thrust \(barbell\)/i, barbell(0.9, 1.25, 1.65, 2.1, 2.6)],
  [/^bent over row \(barbell\)|^pendlay row/i, barbell(0.5, 0.65, 0.82, 1.02, 1.25)],
  [/^bench press \(dumbbell\)/i, dumbbell(0.24, 0.32, 0.42, 0.53, 0.66)],
  [/^hack squat/i, machine(0.8, 1.1, 1.45, 1.85, 2.3)],
  [/^standing calf raise/i, machine(0.6, 0.9, 1.25, 1.65, 2.1)],
  [/^(lying )?leg curl/i, machine(0.38, 0.52, 0.68, 0.88, 1.1)],
];

export function standardFor(exercise: string): Standard | null {
  const named = BY_NAME[exercise];
  if (named) return named;
  for (const [pattern, standard] of BY_PATTERN) if (pattern.test(exercise)) return standard;
  return null;
}

/** The e1RM (kg, as logged) that starts each level at this body weight. */
export function levelThresholds(standard: Standard, bodyWeightKg: number, sex: 'male' | 'female' = 'male'): number[] {
  const scale = REFERENCE_KG * (bodyWeightKg / REFERENCE_KG) ** ALLOMETRIC_EXPONENT * (sex === 'female' ? FEMALE_FACTOR : 1);
  return standard.ratios.map((r) => r * scale);
}

export interface LevelResult {
  /** null below the first level. */
  level: Level | null;
  /** 0 at the start of "beginner", 1 at "novice" … 4 at "elite"; can go below 0 or past 4. */
  score: number;
  thresholds: number[];
  next: { level: Level; kg: number } | null;
}

/** Where an e1RM sits among the levels for this body weight. */
export function strengthLevel(
  standard: Standard,
  /** Per hand for dumbbells (see comparableKg). */
  e1rmKg: number,
  bodyWeightKg: number,
  sex: 'male' | 'female' = 'male',
): LevelResult {
  const thresholds = levelThresholds(standard, bodyWeightKg, sex);
  let index = -1;
  for (let i = 0; i < thresholds.length; i++) if (e1rmKg >= (thresholds[i] ?? Infinity)) index = i;

  let score: number;
  const first = thresholds[0] ?? 1;
  const last = thresholds.at(-1) ?? 1;
  if (index < 0) score = e1rmKg / first - 1;
  else if (index >= thresholds.length - 1) score = thresholds.length - 1 + (e1rmKg - last) / last;
  else {
    const lo = thresholds[index] ?? 0;
    const hi = thresholds[index + 1] ?? lo + 1;
    score = index + (e1rmKg - lo) / (hi - lo);
  }

  const nextIndex = index + 1;
  const nextLevel = LEVELS[nextIndex];
  const nextKg = thresholds[nextIndex];
  return {
    level: index < 0 ? null : (LEVELS[index] ?? null),
    score,
    thresholds,
    next: nextLevel && nextKg !== undefined ? { level: nextLevel, kg: nextKg } : null,
  };
}

/** The body weight on `date`: the latest trend point on or before it, else the earliest known. */
export function bodyWeightOn(weights: readonly { date: string; kg: number }[], date: string): number | null {
  let found: number | null = null;
  for (const w of weights) {
    if (w.date > date) break;
    found = w.kg;
  }
  return found ?? weights[0]?.kg ?? null;
}

/** Pages on strengthlevel.com (community standards from self-reported lifts; needs internet). */
const STRENGTH_LEVEL_SLUGS: Record<string, string> = {
  'Bench Press (Barbell)': 'bench-press',
  'Squat (Barbell)': 'squat',
  'Deadlift (Barbell)': 'deadlift',
  'Romanian Deadlift (Barbell)': 'romanian-deadlift',
  'Bicep Curl (Barbell)': 'barbell-curl',
  'Preacher Curl (Barbell)': 'preacher-curl',
  'Bench Press (Smith Machine)': 'smith-machine-bench-press',
  'Incline Bench Press (Dumbbell)': 'incline-dumbbell-bench-press',
  'Hammer Curl (Dumbbell)': 'hammer-curl',
  'Lateral Raise (Dumbbell)': 'dumbbell-lateral-raise',
  'Dumbbell Row': 'dumbbell-row',
  'Lat Pulldown (Cable)': 'lat-pulldown',
  'Seated Row (Machine)': 'seated-cable-row',
  'Chest Press (Machine)': 'chest-press',
  'Chest Fly (Machine)': 'machine-chest-fly',
  'Seated Shoulder Press (Machine)': 'machine-shoulder-press',
  'Leg Extension (Machine)': 'leg-extension',
  'Leg Press (Machine)': 'sled-leg-press',
  'Seated Leg Curl (Machine)': 'seated-leg-curl',
  'Seated Calf Raise': 'machine-calf-raise',
  'Triceps Rope Pushdown': 'tricep-pushdown',
  'Triceps Pushdown': 'tricep-pushdown',
};

export function strengthLevelUrl(exercise: string): string | null {
  const slug = STRENGTH_LEVEL_SLUGS[exercise];
  return slug ? `https://strengthlevel.com/strength-standards/${slug}/kg` : null;
}
