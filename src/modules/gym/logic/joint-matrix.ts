export type Joint = 'lumbar' | 'shoulder' | 'elbow' | 'knee';

export const JOINTS: readonly Joint[] = ['lumbar', 'shoulder', 'elbow', 'knee'];

/** How hard a set at full intensity presses on each joint, 0–1, whatever muscle it targets. */
export type JointLoad = Readonly<Record<Joint, number>>;

const load = (l: Partial<Record<Joint, number>>): JointLoad => ({ lumbar: 0, shoulder: 0, elbow: 0, knee: 0, ...l });

const NONE = load({});
// Legs and hinges: the lumbar spine holds the bar or the hips.
const DEADLIFT = load({ lumbar: 1, knee: 0.35, shoulder: 0.15, elbow: 0.1 });
const RDL = load({ lumbar: 1, knee: 0.1 });
const SQUAT = load({ lumbar: 0.85, knee: 0.9, shoulder: 0.2 });
const HACK_SQUAT = load({ lumbar: 0.3, knee: 0.9 });
const LUNGE = load({ lumbar: 0.3, knee: 0.75 });
const LEG_PRESS = load({ lumbar: 0.2, knee: 0.7 });
const LEG_EXTENSION = load({ knee: 0.6 });
const LEG_CURL = load({ knee: 0.35 });
const CALF = load({ knee: 0.1 });
const HIP_THRUST = load({ lumbar: 0.3, knee: 0.2 });
const BACK_EXTENSION = load({ lumbar: 0.7 });
// Pulls: the less the torso is supported, the more the lower back works to hold it still.
const BENT_ROW = load({ lumbar: 0.75, shoulder: 0.3, elbow: 0.4 });
const CABLE_ROW = load({ lumbar: 0.45, shoulder: 0.25, elbow: 0.4 });
const SUPPORTED_ROW = load({ lumbar: 0.15, shoulder: 0.25, elbow: 0.4 });
const DUMBBELL_ROW = load({ lumbar: 0.3, shoulder: 0.25, elbow: 0.4 });
const PULLDOWN = load({ lumbar: 0.25, shoulder: 0.35, elbow: 0.35 });
const PULL_UP = load({ lumbar: 0.1, shoulder: 0.5, elbow: 0.45 });
const SHRUG = load({ lumbar: 0.3 });
// Presses: the shoulder carries the most, the elbow locks out.
const BENCH = load({ lumbar: 0.1, shoulder: 0.7, elbow: 0.4 });
const MACHINE_PRESS = load({ lumbar: 0.05, shoulder: 0.5, elbow: 0.35 });
const PUSH_UP = load({ lumbar: 0.1, shoulder: 0.5, elbow: 0.4 });
const DIP = load({ shoulder: 0.8, elbow: 0.6 });
const FLY = load({ shoulder: 0.55, elbow: 0.15 });
const STANDING_PRESS = load({ lumbar: 0.5, shoulder: 0.85, elbow: 0.4 });
const SEATED_PRESS = load({ lumbar: 0.15, shoulder: 0.8, elbow: 0.4 });
const RAISE = load({ shoulder: 0.5, elbow: 0.1 });
const UPRIGHT_ROW = load({ shoulder: 0.7, elbow: 0.2 });
const REAR_DELT = load({ shoulder: 0.3, elbow: 0.15 });
// Arms: the elbow, most in long, stretched positions.
const CURL = load({ shoulder: 0.1, elbow: 0.6 });
const BARBELL_CURL = load({ lumbar: 0.15, shoulder: 0.1, elbow: 0.7 });
const PREACHER = load({ elbow: 0.8 });
const HAMMER = load({ elbow: 0.55 });
const PUSHDOWN = load({ elbow: 0.6 });
const OVERHEAD_EXTENSION = load({ shoulder: 0.35, elbow: 0.8 });
const WRIST = load({ elbow: 0.2 });
// The rest: the core braces the spine, holds hang from the shoulder, and small hip work presses on little.
const LOADED_FLEXION = load({ lumbar: 0.25 });
const BRACE = load({ lumbar: 0.15, shoulder: 0.1 });
const HIP = load({ lumbar: 0.1, knee: 0.05 });
const WALL_SIT = load({ knee: 0.6 });
const CARRY = load({ lumbar: 0.4, shoulder: 0.2, elbow: 0.15 });
const HANG = load({ shoulder: 0.4, elbow: 0.15 });
const PULLOVER = load({ shoulder: 0.55, elbow: 0.2 });

// First match wins. Order matters: "wrist" and "leg curl" before "curl", "romanian" before "deadlift",
// "bench" before "chest press" (a Smith bench is still a bench), "machine row" before any other row,
// "glute kickback" before the triceps one, "bench dip" before "bench".
const RULES: readonly [RegExp, JointLoad][] = [
  [/wrist/i, WRIST],
  [/romanian|rdl|stiff[- ]?leg|good morning|swing/i, RDL],
  [/deadlift|rack pull/i, DEADLIFT],
  [/hack/i, HACK_SQUAT],
  [/split squat|lunge|step ?up/i, LUNGE],
  [/squat/i, SQUAT],
  [/leg press/i, LEG_PRESS],
  [/leg extension/i, LEG_EXTENSION],
  [/leg curl|nordic/i, LEG_CURL],
  [/calf/i, CALF],
  [/hip thrust|glute bridge|pull through/i, HIP_THRUST],
  [/glute|abduct|adduct|lateral leg|clamshell|hydrant|bird ?dog/i, HIP],
  [/back extension|hyperextension|superman/i, BACK_EXTENSION],
  [/wall sit/i, WALL_SIT],
  [/farmer/i, CARRY],
  [/dead hang/i, HANG],
  [/pullover/i, PULLOVER],
  [/preacher/i, PREACHER],
  [/hammer|rope.*curl/i, HAMMER],
  [/curl.*\(barbell\)|barbell curl/i, BARBELL_CURL],
  [/curl/i, CURL],
  [/overhead triceps|triceps extension|french|skull/i, OVERHEAD_EXTENSION],
  [/pushdown|kickback|triceps/i, PUSHDOWN],
  [/dip/i, DIP],
  [/face pull|rear delt|reverse fly/i, REAR_DELT],
  [/upright row/i, UPRIGHT_ROW],
  [/lateral raise|front raise/i, RAISE],
  [/shrug/i, SHRUG],
  [/(seated|machine).*(shoulder|overhead) press|(shoulder|overhead) press.*machine/i, SEATED_PRESS],
  [/shoulder press|overhead press|military|arnold|push press/i, STANDING_PRESS],
  [/bench|floor press|incline press|decline press/i, BENCH],
  [/chest press/i, MACHINE_PRESS],
  [/fly|flye|pec deck|crossover/i, FLY],
  [/push ?up/i, PUSH_UP],
  [/pulldown/i, PULLDOWN],
  [/pull ?up|chin ?up/i, PULL_UP],
  [/chest supported|seal row|inverted row|machine.*row|row.*machine/i, SUPPORTED_ROW],
  [/cable row|seated row/i, CABLE_ROW],
  [/dumbbell row|one arm row/i, DUMBBELL_ROW],
  [/row/i, BENT_ROW],
  [/crunch|sit ?up|(leg|knee) raise|russian twist|toes? to|side bend|wood ?chop/i, LOADED_FLEXION],
  [/plank|ab wheel|dead ?bug|hollow/i, BRACE],
];

/** The load a set of this exercise puts on each joint at full intensity; all zero when nothing matches. */
export function jointLoadOf(exercise: string): JointLoad {
  for (const [pattern, joints] of RULES) if (pattern.test(exercise)) return joints;
  return NONE;
}

