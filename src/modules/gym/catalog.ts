import { language } from '@/core/i18n/language';

import { type CatalogExercise, EXERCISES, type LogKind } from './exercises';
import {
  CHEST_PRESS,
  DEADLIFT,
  HAMMER_CURL,
  HINGE,
  HIP_THRUST,
  type Muscle,
  type MuscleShare,
  OVERHEAD_PRESS,
  PULL,
  SQUAT,
  TRICEPS_PRESS,
  works,
} from './muscles';

const KNOWN: ReadonlyMap<string, CatalogExercise> = new Map(EXERCISES.map((e) => [e.name, e]));

/**
 * Exercises added by hand, with the muscle picked for each. Filled from the
 * database whenever sets are loaded, so every place that asks musclesOf gets
 * the same answer.
 */
const added = new Map<string, readonly MuscleShare[]>();

export function learnExercise(name: string, muscle: Muscle): void {
  if (!KNOWN.has(name)) added.set(name, works(muscle));
}

const OTHER = works('other');

/** A bar thrown up from the floor: the legs and hips do it, the traps finish it. */
const OLYMPIC = works('hamstrings', 'glutes', 'quads', 'traps');

// For names from elsewhere; all of Hevy's own have been through it. Order matters: "neck", "leg curl" and "wrist"
// before "curl", "triceps" before "kickback" and "dip", "rear delt" before "fly", "romanian" before "deadlift".
const KEYWORDS: readonly [RegExp, readonly MuscleShare[]][] = [
  [/\bneck\b/i, OTHER],
  [/wrist/i, works('forearms')],
  [/dragon ?fl|flutter|heel tap|spiderman|v[- ]?up|hollow|\bl[- ]?sit|toes? (to|touch)|side bend|wood ?chop|landmine 180|dead ?bug|scissor/i, works('abs')],
  [/pallof|jack ?knife|cable twist|torso rotation|elbow to knee|mountain climber/i, works('abs')],
  [/lateral leg|clamshell|hydrant|bird ?dog|frog pump|band walk|rear kick/i, works('glutes')],
  [/superman/i, works('lowerBack')],
  [/pull ?apart/i, works('rearDelts')],
  [/\by[- ]raise/i, works('rearDelts', 'traps')],
  [/diamond push/i, TRICEPS_PRESS],
  [/(pike|handstand) push/i, OVERHEAD_PRESS],
  [/romanian|rdl|(stiff|straight)[- ]?leg|good morning|swing/i, HINGE],
  [/deadlift|rack pull/i, DEADLIFT],
  [/thruster|wall ball/i, works('quads', 'glutes', 'frontDelts')],
  [/\bcleans?\b|snatch|high pull/i, OLYMPIC],
  [/leg curl|hamstring|nordic/i, works('hamstrings')],
  [/glute[- ]?ham/i, works('hamstrings', 'glutes')],
  [/calf/i, works('calves')],
  [/triceps dip|bench dip/i, TRICEPS_PRESS],
  [/triceps?|pushdown|skull|\bjm press/i, works('triceps')],
  [/(bench|press).*close[- ]grip|close[- ]grip.*(bench|press)/i, TRICEPS_PRESS],
  [/hip thrust|glute bridge|pull through/i, HIP_THRUST],
  [/glute|kickback|abduct/i, works('glutes')],
  [/adduct/i, works('adductors')],
  [/leg extension|wall sit/i, works('quads')],
  [/squat|leg press|hack|lunge|step ?up|\bsled\b/i, SQUAT],
  [/back extension|hyperextension/i, works('lowerBack')],
  [/rear delt|reverse fly|face pull/i, works('rearDelts')],
  [/upright row/i, works('sideDelts', 'traps')],
  [/lateral raise/i, works('sideDelts')],
  [/front raise/i, works('frontDelts')],
  [/shoulder press|overhead press|military|arnold|push press|landmine press|\bjerk|plate raise|\bhalo\b/i, OVERHEAD_PRESS],
  [/shrug/i, works('traps')],
  [/farmer|\bcarry\b/i, works('forearms', 'traps')],
  [/dead hang/i, works('forearms')],
  [/hammer|rope.*curl|reverse curl/i, HAMMER_CURL],
  [/curl/i, works('biceps')],
  [/fly|flye|pec deck|crossover/i, works('chest')],
  [/bench|chest press|push ?up|dip|(incline|decline|floor|plate|squeeze|hex|svend) press/i, CHEST_PRESS],
  [/front lever/i, works('back', 'abs')],
  [/pullover|straight arm/i, works('back')],
  [/row|pulldown|pull ?up|chin ?up|muscle ?up|traction/i, PULL],
  [/crunch|plank|sit ?up|(leg|knee) raise|ab wheel|oblique|russian twist/i, works('abs')],
];

/** The muscles a set of this exercise counts for, target first. */
export function musclesOf(exercise: string): readonly MuscleShare[] {
  return KNOWN.get(exercise)?.muscles ?? added.get(exercise) ?? musclesByKeyword(exercise);
}

/** The keyword guess alone, for names the catalog doesn't have. */
export function musclesByKeyword(exercise: string): readonly MuscleShare[] {
  for (const [pattern, muscles] of KEYWORDS) if (pattern.test(exercise)) return muscles;
  return OTHER;
}

/** The muscle an exercise targets. */
export function muscleOf(exercise: string): Muscle {
  return musclesOf(exercise)[0]?.muscle ?? 'other';
}

/** Cardio, warm-ups and stretching, as Hevy names them. They stay in the log, and out of sets, volume and strength. */
const NOT_LIFTING =
  /^(aerobics|air bike|battle ropes|boxing|burpee.*|climbing|cycling|elliptical trainer|high knee.*|hiit|hiking|jump rope|jumping jacks?|pilates|recumbent bike|rowing machine|running|skating|ski erg|skiing|snowboarding|spinning|sprints|stair machine.*|stretching|swimming|treadmill|walking|warm up|yoga)$/i;

export const isLifting = (exercise: string) => !NOT_LIFTING.test(exercise);

/** Whether most of the names mean nothing here: Hevy exports its exercises in the language it is set to. */
export function inAnotherLanguage(exercises: readonly string[]): boolean {
  const lifts = exercises.filter(isLifting);
  return lifts.filter((exercise) => muscleOf(exercise) === 'other').length > lifts.length / 2;
}

/** How a set of it is written down (see LogKind); Hevy marks assisted ones in the name. */
export function logKindOf(exercise: string): LogKind {
  return KNOWN.get(exercise)?.kind ?? (/\(assisted\)/i.test(exercise) ? 'assisted' : 'weight');
}

/** What an exercise is called on screen: its Arabic name in Arabic, when it has one. */
export function exerciseLabel(exercise: string): string {
  return language === 'ar' ? (KNOWN.get(exercise)?.ar ?? exercise) : exercise;
}
