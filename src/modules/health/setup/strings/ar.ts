import { oblique } from '@/core/i18n/arabic';

import type { GoalBlock } from '../../logic/healthy-weight';
import type { ActivityLevel } from '../../settings';
import type { ProgramType } from '../../types';
import type { BodyProblem, DayProblem, GoalProblem, Pace } from '../draft';

/** The first-run setup, in Arabic. */
export const ar = {
  next: 'التالي',
  back: 'رجوع',
  /** For screen readers: the bar at the top is the way through the questions. */
  step: (n: number, all: number) => `السؤال ${n} من ${all}`,
  plates: { about: 'معلوماتك', goal: 'هدفك', day: 'يومك', tracking: 'المتابعة' },
  welcome: {
    title: 'كم سعرة يحرق جسمك فعلاً؟',
    body: 'المعادلات تخمّن. كيلونار يقارن ما تأكله بما يقوله الميزان، أسبوعاً بعد أسبوع، فيعرف حرقك الحقيقي ويعدّل هدفك عليه.',
    questions: 'أربعة أسئلة قصيرة تملأ البار. ما تكتبه يبقى على هاتفك.',
    start: 'ابدأ',
    restore: 'لديّ نسخة احتياطية',
  },
  about: {
    title: 'معلوماتك',
    body: 'منها يُحسب ما يحرقه جسمك وهو مرتاح.',
    sexes: { male: 'ذكر', female: 'أنثى' },
    birthYear: 'سنة الميلاد',
    height: 'الطول',
    weight: 'وزنك اليوم',
    weightHint: 'والأدقّ كل يوم صباحاً، قبل الأكل',
    problems: {
      sex: 'اختر واحداً: المعادلة تختلف بينهما.',
      birthYear: 'اكتب السنة كاملة، مثل 1995.',
      tooYoung: 'التطبيق لمن عمره 13 سنة فأكثر.',
      height: 'اكتب الطول بالسنتيمتر، بين 120 و230.',
      weight: 'اكتب الوزن بالكيلوغرام، بين 20 و300.',
    } satisfies Record<BodyProblem, string>,
  },
  goal: {
    title: 'ماذا تريد؟',
    options: {
      cut: { title: 'خسارة الدهون', subtitle: 'مع المحافظة على العضل' },
      maintain: { title: 'تثبيت الوزن', subtitle: 'أن تعرف كم تأكل لتبقى كما أنت' },
      bulk: { title: 'بناء العضل', subtitle: 'زيادة بطيئة، بأقل دهون' },
    } satisfies Record<ProgramType, { title: string; subtitle: string }>,
    blocks: {
      young: 'قبل عمر 18، خسارة الوزن أو زيادته قرار طبيب.',
      underweight: 'وزنك عند أدنى الصحي لطولك أو تحته.',
    } satisfies Record<GoalBlock, string>,
    weight: 'الوزن الذي تريده',
    healthy: (min: string, max: string) => `الصحي لطولك: ${min} إلى ${max} كغ`,
    pace: 'السرعة',
    paces: { gentle: 'هادئة', moderate: 'معتدلة', fast: 'سريعة' } satisfies Record<Pace, string>,
    perWeek: (kg: string) => `نحو ${kg} كغ في الأسبوع`,
    arrival: (when: string) => `تصل إليه في ${when} تقريباً`,
    fastCut: 'الأسرع يحتاج التزاماً أكثر بالبروتين والتمرين حتى لا يذهب العضل مع الدهون.',
    fastBulk: 'الأسرع يعني دهوناً أكثر مع العضل.',
    pregnancy: 'في الحمل والرضاعة: لا تقليل للسعرات إلا مع طبيب.',
    problems: {
      goal: 'اختر هدفاً لتكمل.',
      goalWeight: 'اكتب الوزن الذي تريد الوصول إليه.',
      notLower: 'يجب أن يكون أقل من وزنك الآن.',
      notHigher: 'يجب أن يكون أعلى من وزنك الآن.',
      tooLow: 'هذا تحت الوزن الصحي لطولك.',
    } satisfies Record<GoalProblem, string>,
  },
  day: {
    title: 'كيف يمرّ يومك؟',
    body: 'من هنا يبدأ التقدير، ثم تصحّحه خطواتك ووزنك.',
    options: {
      sitting: { title: 'جلوس معظم الوقت', subtitle: 'مكتب أو دراسة أو قيادة' },
      light: { title: 'حركة متوسطة', subtitle: 'مشي وشغل بيت بين الجلوس' },
      active: { title: 'على قدميك معظم الوقت', subtitle: 'مطعم أو بناء أو تمريض مثلاً' },
    } satisfies Record<ActivityLevel, { title: string; subtitle: string }>,
    training: 'كم يوماً تتمرّن في الأسبوع؟',
    noTraining: 'بلا تمرين يختفي تبويب الجيم، ويعود من الإعدادات متى شئت.',
    problems: {
      activity: 'اختر أقرب وصف ليومك.',
      trainingDays: 'اختر عدد الأيام، ولو كان صفراً.',
    } satisfies Record<DayProblem, string>,
  },
  tracking: {
    title: 'ما يصل تلقائياً',
    connectTitle: 'خطواتك ونومك وأكلك',
    connectBody: 'إذا كانت ساعتك أو هاتفك أو تطبيق طعامك يكتب في Health Connect، يقرأ التطبيق منه ولا تسجّل شيئاً مرتين.',
    connect: 'ربط Health Connect',
    connecting: 'جارٍ القراءة…',
    connected: 'متصل',
    found: (activity: string, food: string | null) => (food === null ? `وصل نشاط ${oblique(activity)}.` : `وصل نشاط ${oblique(activity)}، وأكل ${oblique(food)}.`),
    foundNothing: 'لا شيء فيه بعد. متى كتب فيه تطبيق أو ساعة، يصل تلقائياً.',
    install: 'فتح المتجر',
    notInstalled: 'غير مثبّت على هاتفك، أو يحتاج إلى تحديث. يمكنك ربطه لاحقاً من الإعدادات.',
    unsupported: 'يحتاج Health Connect إلى أندرويد 9 أو أحدث. على هذا الهاتف تسجّل بنفسك.',
    refused: 'لم يُسمح بالقراءة. يمكنك ربطه لاحقاً من الإعدادات.',
    remind: 'ذكّرني',
    remindBody: 'بالوزن صباحاً، ومراجعة الأسبوع، وموعد القياس.',
    remindRefused: 'الهاتف لم يسمح بالإشعارات. يمكنك السماح لاحقاً من الإعدادات.',
    extras: 'إضافات لمن يحتاجها',
    extrasHint: 'كلها في الإعدادات أيضاً، تشغّلها وتطفئها متى شئت.',
  },
  plan: {
    title: { cut: 'هدفك لخسارة الدهون', maintain: 'هدفك لتثبيت الوزن', bulk: 'هدفك لبناء العضل' } satisfies Record<ProgramType, string>,
    perDay: 'سعرة في اليوم',
    burn: (kcal: string) => `تحرق الآن نحو ${kcal} في اليوم`,
    fromSteps: 'محسوبة من جسمك ومن خطواتك الأخيرة.',
    fromFormula: 'محسوبة من جسمك ومن وصف يومك.',
    under: (kcal: string, kg: string) => `هدفك أقل بـ${kcal}: نحو ${kg} كغ أقل كل أسبوع.`,
    over: (kcal: string, kg: string) => `هدفك أعلى بـ${kcal}: نحو ${kg} كغ أكثر كل أسبوع.`,
    same: 'وهدفك مثلها، فيبقى وزنك مكانه.',
    arrival: (kg: string, when: string) => `تصل إلى ${kg} كغ في ${when} تقريباً.`,
    minimum: (kcal: string) => `الهدف واقف عند ${kcal}: لا يُنصح بأقل منها دون متابعة طبيب. لذلك تسير أبطأ مما اخترت، والمشي يعوّض الفرق.`,
    range: (min: string, max: string) => `${min}–${max} غ`,
    nextTitle: 'ماذا بعد؟',
    next: [
      'زِن نفسك صباحاً، قدر ما تستطيع من الأيام.',
      'سجّل ما تأكله هنا، أو دعه يصل من تطبيق طعامك.',
      'بعد ثلاثة أسابيع يبدأ الميزان بتصحيح الهدف. وبعد نحو ستة يعرف التطبيق حرقك الحقيقي من وزنك وأكلك، ويتبعه هدفك كل أسبوع.',
    ],
    disclaimer: 'هذه تقديرات للمتابعة الشخصية، وليست نصيحة طبية. اسأل طبيبك أولاً إن كنت مريضاً أو تتناول دواءً أو مررت باضطراب في الأكل.',
    start: 'فتح التطبيق',
  },
} as const;
