import {
  CHEST_PRESS,
  DEADLIFT,
  HAMMER_CURL,
  HINGE,
  HIP_THRUST,
  type MuscleShare,
  OVERHEAD_PRESS,
  PULL,
  SQUAT,
  TRICEPS_PRESS,
  works,
} from './muscles';

/**
 * How a set of it is written down. weight: kg and reps. reps: the body's own
 * weight, any added kg optional. time: seconds. assisted: the kg are the
 * machine's help, so fewer is harder.
 */
export type LogKind = 'weight' | 'reps' | 'time' | 'assisted';

export interface CatalogExercise {
  /**
   * What its sets are stored under. The same names Hevy uses, so workouts
   * imported from there and logged here are one history.
   */
  name: string;
  ar: string;
  /** Target first. */
  muscles: readonly MuscleShare[];
  kind?: LogKind;
}

const CHEST = works('chest');
const BICEPS = works('biceps');
const TRICEPS = works('triceps');
const GLUTES = works('glutes');
const HAMSTRINGS = works('hamstrings');
const CALVES = works('calves');
const ABS = works('abs');

/** Every exercise offered when logging, muscle by muscle, the common ones first. */
export const EXERCISES: readonly CatalogExercise[] = [
  { name: 'Bench Press (Barbell)', ar: 'بنش بالبار', muscles: CHEST_PRESS },
  { name: 'Bench Press (Dumbbell)', ar: 'بنش بالدمبل', muscles: CHEST_PRESS },
  { name: 'Bench Press (Smith Machine)', ar: 'بنش بجهاز سميث', muscles: CHEST_PRESS },
  { name: 'Incline Bench Press (Barbell)', ar: 'بنش مائل بالبار', muscles: CHEST_PRESS },
  { name: 'Incline Bench Press (Dumbbell)', ar: 'بنش مائل بالدمبل', muscles: CHEST_PRESS },
  { name: 'Incline Bench Press (Smith Machine)', ar: 'بنش مائل بجهاز سميث', muscles: CHEST_PRESS },
  { name: 'Decline Bench Press (Barbell)', ar: 'بنش منحدر بالبار', muscles: CHEST_PRESS },
  { name: 'Chest Press (Machine)', ar: 'ضغط الصدر بالآلة', muscles: CHEST_PRESS },
  { name: 'Incline Chest Press (Machine)', ar: 'ضغط الصدر المائل بالآلة', muscles: CHEST_PRESS },
  { name: 'Chest Fly (Machine)', ar: 'تفتيح الصدر بالآلة', muscles: CHEST },
  { name: 'Butterfly (Pec Deck)', ar: 'فراشة الصدر بالآلة', muscles: CHEST },
  { name: 'Chest Fly (Dumbbell)', ar: 'تفتيح الصدر بالدمبل', muscles: CHEST },
  { name: 'Cable Fly Crossovers', ar: 'تفتيح الصدر بالكيبل', muscles: CHEST },
  { name: 'Push Up', ar: 'ضغط أرضي', muscles: CHEST_PRESS, kind: 'reps' },
  { name: 'Chest Dip', ar: 'متوازي للصدر', muscles: CHEST_PRESS, kind: 'reps' },
  { name: 'Chest Dip (Assisted)', ar: 'متوازي للصدر بمساعدة', muscles: CHEST_PRESS, kind: 'assisted' },

  { name: 'Lat Pulldown (Cable)', ar: 'سحب علوي بالكيبل', muscles: PULL },
  { name: 'Lat Pulldown - Close Grip (Cable)', ar: 'سحب علوي بقبضة ضيقة', muscles: PULL },
  { name: 'Lat Pulldown (Machine)', ar: 'سحب علوي بالآلة', muscles: PULL },
  { name: 'Pull Up', ar: 'عقلة', muscles: PULL, kind: 'reps' },
  { name: 'Pull Up (Assisted)', ar: 'عقلة بمساعدة', muscles: PULL, kind: 'assisted' },
  { name: 'Chin Up', ar: 'عقلة بقبضة معكوسة', muscles: PULL, kind: 'reps' },
  { name: 'Seated Cable Row - V Grip (Cable)', ar: 'سحب أرضي بالكيبل', muscles: PULL },
  { name: 'Seated Cable Row - Bar Grip', ar: 'سحب أرضي بقبضة عريضة', muscles: PULL },
  { name: 'Seated Row (Machine)', ar: 'تجديف جالساً بالآلة', muscles: PULL },
  { name: 'Iso-Lateral Row (Machine)', ar: 'تجديف منفصل بالآلة', muscles: PULL },
  { name: 'Bent Over Row (Barbell)', ar: 'تجديف بالبار', muscles: PULL },
  { name: 'Bent Over Row (Dumbbell)', ar: 'تجديف بالدمبل', muscles: PULL },
  { name: 'Dumbbell Row', ar: 'تجديف بدمبل واحد', muscles: PULL },
  { name: 'T Bar Row', ar: 'تجديف تي بار', muscles: PULL },
  { name: 'Chest Supported Incline Row (Dumbbell)', ar: 'تجديف على مقعد مائل', muscles: PULL },
  { name: 'Inverted Row', ar: 'تجديف معلّق بوزن الجسم', muscles: PULL, kind: 'reps' },
  { name: 'Straight Arm Lat Pulldown (Cable)', ar: 'سحب بذراعين مستقيمتين', muscles: works('back') },
  { name: 'Pullover (Dumbbell)', ar: 'بول أوفر بالدمبل', muscles: works('back') },

  { name: 'Overhead Press (Barbell)', ar: 'ضغط الكتف بالبار', muscles: OVERHEAD_PRESS },
  { name: 'Shoulder Press (Dumbbell)', ar: 'ضغط الكتف بالدمبل', muscles: OVERHEAD_PRESS },
  { name: 'Seated Shoulder Press (Machine)', ar: 'ضغط الكتف بالآلة', muscles: OVERHEAD_PRESS },
  { name: 'Overhead Press (Smith Machine)', ar: 'ضغط الكتف بجهاز سميث', muscles: OVERHEAD_PRESS },
  { name: 'Arnold Press (Dumbbell)', ar: 'ضغط أرنولد بالدمبل', muscles: OVERHEAD_PRESS },
  { name: 'Front Raise (Dumbbell)', ar: 'رفرفة أمامية بالدمبل', muscles: works('frontDelts') },
  { name: 'Lateral Raise (Dumbbell)', ar: 'رفرفة جانبية بالدمبل', muscles: works('sideDelts') },
  { name: 'Lateral Raise (Cable)', ar: 'رفرفة جانبية بالكيبل', muscles: works('sideDelts') },
  { name: 'Lateral Raise (Machine)', ar: 'رفرفة جانبية بالآلة', muscles: works('sideDelts') },
  { name: 'Upright Row (Barbell)', ar: 'سحب البار إلى الذقن', muscles: works('sideDelts', 'traps') },
  { name: 'Rear Delt Reverse Fly (Machine)', ar: 'رفرفة خلفية بالآلة', muscles: works('rearDelts') },
  { name: 'Rear Delt Reverse Fly (Dumbbell)', ar: 'رفرفة خلفية بالدمبل', muscles: works('rearDelts') },
  { name: 'Face Pull', ar: 'سحب إلى الوجه بالحبل', muscles: works('rearDelts') },

  { name: 'Bicep Curl (Dumbbell)', ar: 'بايسبس بالدمبل', muscles: BICEPS },
  { name: 'Bicep Curl (Barbell)', ar: 'بايسبس بالبار', muscles: BICEPS },
  { name: 'EZ Bar Biceps Curl', ar: 'بايسبس بالبار المتعرّج', muscles: BICEPS },
  { name: 'Bicep Curl (Cable)', ar: 'بايسبس بالكيبل', muscles: BICEPS },
  { name: 'Bicep Curl (Machine)', ar: 'بايسبس بالآلة', muscles: BICEPS },
  { name: 'Hammer Curl (Dumbbell)', ar: 'هامر بالدمبل', muscles: HAMMER_CURL },
  { name: 'Cross Body Hammer Curl', ar: 'هامر متقاطع بالدمبل', muscles: HAMMER_CURL },
  { name: 'Rope Cable Curl', ar: 'هامر بالحبل', muscles: HAMMER_CURL },
  { name: 'Seated Incline Curl (Dumbbell)', ar: 'بايسبس على مقعد مائل', muscles: BICEPS },
  { name: 'Preacher Curl (Barbell)', ar: 'بايسبس ارتكاز بالبار', muscles: BICEPS },
  { name: 'Preacher Curl (Dumbbell)', ar: 'بايسبس ارتكاز بالدمبل', muscles: BICEPS },
  { name: 'Preacher Curl (Machine)', ar: 'بايسبس ارتكاز بالآلة', muscles: BICEPS },
  { name: 'Concentration Curl', ar: 'بايسبس تركيز', muscles: BICEPS },
  { name: 'Spider Curl (Dumbbell)', ar: 'سبايدر كيرل بالدمبل', muscles: BICEPS },

  { name: 'Triceps Rope Pushdown', ar: 'ترايسبس بالحبل', muscles: TRICEPS },
  { name: 'Triceps Pushdown', ar: 'ترايسبس بالكيبل', muscles: TRICEPS },
  { name: 'Overhead Triceps Extension (Cable)', ar: 'ترايسبس فوق الرأس بالكيبل', muscles: TRICEPS },
  { name: 'Triceps Extension (Dumbbell)', ar: 'ترايسبس فوق الرأس بالدمبل', muscles: TRICEPS },
  { name: 'Triceps Extension (Machine)', ar: 'ترايسبس بالآلة', muscles: TRICEPS },
  { name: 'Skullcrusher (Barbell)', ar: 'ترايسبس مستلقياً بالبار', muscles: TRICEPS },
  { name: 'Triceps Kickback (Dumbbell)', ar: 'ترايسبس خلفي بالدمبل', muscles: TRICEPS },
  { name: 'Bench Press - Close Grip (Barbell)', ar: 'بنش بقبضة ضيقة', muscles: TRICEPS_PRESS },
  { name: 'Triceps Dip', ar: 'متوازي للترايسبس', muscles: TRICEPS_PRESS, kind: 'reps' },
  { name: 'Bench Dip', ar: 'ترايسبس على المقعد', muscles: TRICEPS_PRESS, kind: 'reps' },

  { name: 'Seated Palms Up Wrist Curl', ar: 'ثني الرسغ بالدمبل', muscles: works('forearms') },
  { name: 'Reverse Curl (Barbell)', ar: 'بايسبس بقبضة معكوسة', muscles: HAMMER_CURL },
  { name: 'Farmers Walk', ar: 'مشي المزارع', muscles: works('forearms', 'traps'), kind: 'time' },
  { name: 'Dead Hang', ar: 'تعلّق على العقلة', muscles: works('forearms'), kind: 'time' },

  { name: 'Squat (Barbell)', ar: 'سكوات بالبار', muscles: SQUAT },
  { name: 'Squat (Smith Machine)', ar: 'سكوات بجهاز سميث', muscles: SQUAT },
  { name: 'Front Squat', ar: 'سكوات أمامي بالبار', muscles: SQUAT },
  { name: 'Goblet Squat', ar: 'سكوات جوبلت بالدمبل', muscles: SQUAT },
  { name: 'Hack Squat (Machine)', ar: 'هاك سكوات بالآلة', muscles: SQUAT },
  { name: 'Pendulum Squat (Machine)', ar: 'سكوات بندول بالآلة', muscles: SQUAT },
  { name: 'Squat (Bodyweight)', ar: 'سكوات بوزن الجسم', muscles: SQUAT, kind: 'reps' },
  { name: 'Leg Press (Machine)', ar: 'ضغط الأرجل بالآلة', muscles: SQUAT },
  { name: 'Leg Extension (Machine)', ar: 'مدّ الأرجل بالآلة', muscles: works('quads') },
  { name: 'Bulgarian Split Squat (Dumbbell)', ar: 'سكوات بلغاري بالدمبل', muscles: SQUAT },
  { name: 'Lunge (Dumbbell)', ar: 'طعنات بالدمبل', muscles: SQUAT },
  { name: 'Lunge', ar: 'طعنات بوزن الجسم', muscles: SQUAT, kind: 'reps' },
  { name: 'Dumbbell Step Up', ar: 'صعود الصندوق بالدمبل', muscles: SQUAT },
  { name: 'Wall Sit', ar: 'جلوس على الحائط', muscles: works('quads'), kind: 'time' },

  { name: 'Romanian Deadlift (Barbell)', ar: 'ديدليفت روماني بالبار', muscles: HINGE },
  { name: 'Romanian Deadlift (Dumbbell)', ar: 'ديدليفت روماني بالدمبل', muscles: HINGE },
  { name: 'Deadlift (Barbell)', ar: 'ديدليفت بالبار', muscles: DEADLIFT },
  { name: 'Deadlift (Trap bar)', ar: 'ديدليفت بالبار السداسي', muscles: DEADLIFT },
  { name: 'Sumo Deadlift', ar: 'ديدليفت سومو', muscles: DEADLIFT },
  { name: 'Rack Pull', ar: 'ديدليفت جزئي', muscles: DEADLIFT },
  { name: 'Good Morning (Barbell)', ar: 'جود مورنينغ بالبار', muscles: HINGE },
  { name: 'Kettlebell Swing', ar: 'أرجحة الكيتل بل', muscles: HINGE },
  { name: 'Seated Leg Curl (Machine)', ar: 'ثني الأرجل جالساً', muscles: HAMSTRINGS },
  { name: 'Lying Leg Curl (Machine)', ar: 'ثني الأرجل مستلقياً', muscles: HAMSTRINGS },
  { name: 'Nordic Hamstrings Curls', ar: 'نورديك للفخذ الخلفي', muscles: HAMSTRINGS, kind: 'reps' },

  { name: 'Hip Thrust (Barbell)', ar: 'دفع الحوض بالبار', muscles: HIP_THRUST },
  { name: 'Hip Thrust (Machine)', ar: 'دفع الحوض بالآلة', muscles: HIP_THRUST },
  { name: 'Hip Thrust (Smith Machine)', ar: 'دفع الحوض بجهاز سميث', muscles: HIP_THRUST },
  { name: 'Glute Bridge', ar: 'جسر الأرداف', muscles: HIP_THRUST, kind: 'reps' },
  { name: 'Cable Pull Through', ar: 'سحب الكيبل بين الساقين', muscles: HIP_THRUST },
  { name: 'Glute Kickback (Machine)', ar: 'رفس خلفي بالآلة', muscles: GLUTES },
  { name: 'Standing Cable Glute Kickbacks', ar: 'رفس خلفي بالكيبل', muscles: GLUTES },
  { name: 'Hip Abduction (Machine)', ar: 'إبعاد الفخذين بالآلة', muscles: GLUTES },
  { name: 'Hip Adduction (Machine)', ar: 'ضمّ الفخذين بالآلة', muscles: works('adductors') },

  { name: 'Standing Calf Raise (Machine)', ar: 'سمانة واقفاً بالآلة', muscles: CALVES },
  { name: 'Seated Calf Raise', ar: 'سمانة جالساً', muscles: CALVES },
  { name: 'Calf Press (Machine)', ar: 'سمانة بآلة ضغط الأرجل', muscles: CALVES },
  { name: 'Standing Calf Raise', ar: 'سمانة بوزن الجسم', muscles: CALVES, kind: 'reps' },

  { name: 'Back Extension (Machine)', ar: 'تمديد الظهر بالآلة', muscles: works('lowerBack') },
  { name: 'Back Extension (Hyperextension)', ar: 'تمديد الظهر على المقعد', muscles: works('lowerBack'), kind: 'reps' },
  { name: 'Shrug (Dumbbell)', ar: 'رفع الأكتاف بالدمبل', muscles: works('traps') },
  { name: 'Shrug (Barbell)', ar: 'رفع الأكتاف بالبار', muscles: works('traps') },

  { name: 'Crunch', ar: 'كرنش', muscles: ABS, kind: 'reps' },
  { name: 'Crunch (Machine)', ar: 'كرنش بالآلة', muscles: ABS },
  { name: 'Cable Crunch', ar: 'كرنش بالكيبل', muscles: ABS },
  { name: 'Decline Crunch', ar: 'كرنش منحدر', muscles: ABS, kind: 'reps' },
  { name: 'Bicycle Crunch', ar: 'كرنش الدراجة', muscles: ABS, kind: 'reps' },
  { name: 'Sit Up', ar: 'جلوس من الاستلقاء', muscles: ABS, kind: 'reps' },
  { name: 'Hanging Leg Raise', ar: 'رفع الأرجل معلّقاً', muscles: ABS, kind: 'reps' },
  { name: 'Hanging Knee Raise', ar: 'رفع الركبتين معلّقاً', muscles: ABS, kind: 'reps' },
  { name: 'Lying Leg Raise', ar: 'رفع الأرجل مستلقياً', muscles: ABS, kind: 'reps' },
  { name: 'Ab Wheel', ar: 'عجلة البطن', muscles: ABS, kind: 'reps' },
  { name: 'Russian Twist (Weighted)', ar: 'لفّ روسي بوزن', muscles: ABS },
  { name: 'Russian Twist (Bodyweight)', ar: 'لفّ روسي بوزن الجسم', muscles: ABS, kind: 'reps' },
  { name: 'Plank', ar: 'بلانك', muscles: ABS, kind: 'time' },
  { name: 'Side Plank', ar: 'بلانك جانبي', muscles: ABS, kind: 'time' },
];
