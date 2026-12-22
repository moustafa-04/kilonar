export type Muscle =
  | 'chest'
  | 'back'
  | 'lowerBack'
  | 'frontDelts'
  | 'sideDelts'
  | 'rearDelts'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'traps'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'adductors'
  | 'calves'
  | 'abs'
  | 'other';

export const MUSCLE_ORDER: readonly Muscle[] = [
  'chest',
  'back',
  'frontDelts',
  'sideDelts',
  'rearDelts',
  'biceps',
  'triceps',
  'forearms',
  'quads',
  'hamstrings',
  'glutes',
  'adductors',
  'calves',
  'lowerBack',
  'traps',
  'abs',
  'other',
];

/** One muscle an exercise works, and how much of each set counts for it. */
export interface MuscleShare {
  muscle: Muscle;
  share: number;
}

/** A set counts in full for the muscle it targets and half for each muscle that helps. */
export const HELPER_SHARE = 0.5;

export const works = (target: Muscle, ...helpers: Muscle[]): readonly MuscleShare[] => [
  { muscle: target, share: 1 },
  ...helpers.map((muscle) => ({ muscle, share: HELPER_SHARE })),
];

export const CHEST_PRESS = works('chest', 'triceps', 'frontDelts');
export const PULL = works('back', 'biceps', 'rearDelts');
export const OVERHEAD_PRESS = works('frontDelts', 'sideDelts', 'triceps');
export const SQUAT = works('quads', 'glutes');
export const HINGE = works('hamstrings', 'glutes', 'lowerBack');
export const HIP_THRUST = works('glutes', 'hamstrings');
/** A narrow grip or an upright body moves the work from the chest to the triceps. */
export const TRICEPS_PRESS = works('triceps', 'chest', 'frontDelts');
/** The neutral grip brings in the brachioradialis, a forearm muscle. */
export const HAMMER_CURL = works('biceps', 'forearms');
/** Legs and lower back both lift the bar; traps and grip only hold it. */
export const DEADLIFT: readonly MuscleShare[] = [
  { muscle: 'hamstrings', share: 1 },
  { muscle: 'glutes', share: 1 },
  { muscle: 'lowerBack', share: 1 },
  { muscle: 'traps', share: HELPER_SHARE },
  { muscle: 'forearms', share: HELPER_SHARE },
];
