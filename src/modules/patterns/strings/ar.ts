import type { MetricArea, MetricWords } from '@/core/modules/types';

import type { FindingStatus, Vote } from '../repo';

/** A metric in a sentence. */
export type Named = Pick<MetricWords, 'label' | 'agreement'>;
/** A difference, already in words: "أطول" and "45 د". */
export interface Change {
  word: string;
  amount: string;
}
/** Days after the metric that explains. */
export type Lag = 0 | 1 | 2;

const be = (m: Named) => (m.agreement === 'feminine' ? 'تكون' : 'يكون');
const by = (c: Change) => `${c.word} بـ ${c.amount}`;
const LAG = ['في اليوم نفسه', 'في اليوم التالي', 'بعد يومين'] as const;
/** The reported metric and its difference: "يكون نبض الراحة في اليوم التالي أعلى بـ 2 ن/د عادةً". */
const usually = (b: Named, lag: Lag, c: Change) => `${be(b)} ${b.label} ${LAG[lag]} ${by(c)} عادةً`;

/** Arabic (فصحى) text of the pattern detector. */
export const ar = {
  title: 'الاكتشافات',
  subtitle: 'أنماط يجدها التطبيق في بياناتك',
  todayTitle: 'اكتشاف هذا الأسبوع',
  runNow: 'ابحث الآن',
  running: 'جارٍ البحث في بياناتك…',
  lastRun: (when: string, tests: string, ms: string) => `آخر بحث: ${when}، ${tests} اختباراً في ${ms} ث`,
  never: 'لم يُجرَ البحث بعد. يبحث التطبيق كل أسبوع تلقائياً، ويمكنك البدء الآن.',
  noFindings:
    'فحص التطبيق كل العلاقات الممكنة بين بياناتك، ولم يجد بعد نمطاً قوياً بما يكفي. المعايير صارمة عمداً حتى لا يعرض صدفة: يجب أن يتكرّر النمط في النصف الأول والنصف الثاني من بياناتك، وأن يبقى بعد تصحيح كثرة الاختبارات. كلما تجمّعت أيام أكثر من النوم والخطوات والوزن والسعرات زادت فرص الاكتشاف.',
  tooEarly: (days: string) =>
    `يبحث التطبيق كل أسبوع عن أنماط تتكرّر في أيامك، كأثر نومك أو خطواتك على وزنك وتمرينك. يبدأ البحث حين يتجمّع ${days} على الأقل.`,
  noNew: 'لا اكتشافات جديدة هذا الأسبوع. الاكتشافات السابقة ما زالت قائمة.',
  thisWeek: 'جديد هذا الأسبوع',
  all: 'كل الاكتشافات الحالية',
  open: 'كل الاكتشافات',
  areas: {
    all: 'الكل',
    body: 'الجسم',
    nutrition: 'التغذية',
    sleep: 'النوم',
    activity: 'النشاط',
    training: 'التمرين',
    calendar: 'التقويم',
  } satisfies Record<MetricArea | 'all', string>,
  status: {
    new: 'جديد',
    stronger: 'أقوى من قبل',
    weaker: 'أضعف من قبل',
    repeat: 'سابق',
  } satisfies Record<FindingStatus, string>,
  votes: {
    useful: '👍 مفيد',
    known: '🤷 معروف',
    wrong: '👎 خطأ',
  } satisfies Record<Vote, string>,
  details: 'التفاصيل',
  hideDetails: 'إخفاء التفاصيل',
  notification: {
    title: 'اكتشافات جديدة عنك',
    body: (n: number) =>
      n === 1
        ? 'ظهر نمط جديد في بياناتك هذا الأسبوع'
        : n === 2
          ? 'ظهر نمطان جديدان في بياناتك هذا الأسبوع'
          : n <= 10
            ? `ظهرت ${n} أنماط جديدة في بياناتك هذا الأسبوع`
            : `ظهر ${n} نمطاً جديداً في بياناتك هذا الأسبوع`,
  },
  report: {
    searches: 'مرات البحث',
    newFindings: 'اكتشافات جديدة',
    current: 'اكتشافات قائمة',
    strongest: 'أقوى الاكتشافات',
  },
  carbs: {
    title: 'الكارب والأداء',
    when: (lag: 0 | 1) => (lag === 1 ? 'في اليوم السابق' : 'في يوم التمرين نفسه'),
    up: (pct: string, grams: string, when: string) =>
      `أداؤك في التمرين يرتفع بنسبة ${pct}% عندما تتناول أكثر من ${grams} غ كارب ${when}.`,
    down: (pct: string, grams: string, when: string) =>
      `أداؤك في التمرين ينخفض بنسبة ${pct}% عندما تتناول أكثر من ${grams} غ كارب ${when}.`,
    flat: (grams: string, when: string) =>
      `لا يتغيّر أداؤك في التمرين بوضوح بين الأيام التي تتناول فيها أكثر من ${grams} غ كارب ${when} والأيام الأقل.`,
    volume: (higher: boolean, pct: string) => `والحجم التدريبي ${higher ? 'أعلى' : 'أقل'} بـ ${pct}%.`,
    basis: (sessions: number, confidence: string) => `أداؤك هو متوسط الـ 1RM التقديري، استناداً إلى ${sessions} حصة، ${confidence}`,
    confidence: { clear: 'نمط واضح', possible: 'إشارة أولية', chance: 'قد يكون صدفة' },
    notEnough: (have: number) =>
      `ربط الكارب بأدائك يحتاج إلى 12 حصة على الأقل يمكن مقارنتها بحصص قبلها، مع تسجيل الكارب في اليوم السابق أو اليوم نفسه (حتى الآن ${have}).`,
  },
  disclaimer: 'هذه أنماط تتكرّر في بياناتك، وليست بالضرورة سبباً ونتيجة.',
  basis: (days: string) => `استناداً إلى ${days}`,
  detail: {
    period: (from: string, to: string) => `الفترة: ${from} – ${to}`,
    stats: (q: string, effect: string) => `احتمال الصدفة بعد تصحيح الاختبارات المتعددة (q): ${q}، حجم الأثر: ${effect}`,
    groups: 'المتوسطات',
    relative: 'القيم مقارنةً بمعدّلك في الأيام الـ 28 السابقة لكل يوم.',
  },
  /** The findings themselves: "عندما… يكون… عادةً", never "X causes Y". */
  sentence: {
    /** Both sides are how A compares with its usual: "أطول" and "أقصر". */
    relationship: (a: Named, b: Named, lag: Lag, c: Change, high: string, low: string) =>
      `عندما ${be(a)} ${a.label} ${high} من معتادك، ${usually(b, lag, c)} مقارنةً بالأيام التي ${be(a)} فيها ${low}.`,
    /** A under one value against A at another or above. */
    cut: (a: Named, b: Named, lag: Lag, c: Change, below: string, above: string) =>
      `عندما ${be(a)} ${a.label} ${below}، ${usually(b, lag, c)} مقارنةً بالأيام التي ${be(a)} فيها ${above}.`,
    /** The same, where the metric has clauses of its own (see MetricWords.cut). */
    cutWhen: (below: string, above: string, b: Named, lag: Lag, c: Change) => `عندما ${below}، ${usually(b, lag, c)} مقارنةً بالأيام التي ${above}.`,
    /** Two kinds of day: rest days against training days. */
    kinds: (low: string, high: string, b: Named, lag: Lag, c: Change) => `في ${low}، ${usually(b, lag, c)} مقارنةً ب${high}.`,
    streak: (a: Named, b: Named, lag: Lag, c: Change, below: string) =>
      `بعد يومين متتاليين أو أكثر ${be(a)} فيهما ${a.label} ${below}، ${usually(b, lag, c)} مقارنةً بالأيام العادية.`,
    weekday: (b: Named, days: readonly string[], c: Change) =>
      `${be(b)} ${b.label} ${days.map((day) => `يوم ${day}`).join(' و')} ${by(c)} عادةً من بقية أيام الأسبوع.`,
    changePoint: (b: Named, date: string, c: Change, pct: string | null, from: string, to: string, event: { name: string; date: string } | null) =>
      `منذ نحو ${date} ${b.agreement === 'feminine' ? 'صارت' : 'صار'} ${b.label} ${by(c)}${pct === null ? '' : ` (${pct}%)`}: من ${from} إلى ${to} في المتوسط${event === null ? '' : `، وتزامن ذلك مع ${event.name} في ${event.date}`}.`,
    prContext: (a: Named, dayBefore: boolean, c: Change) =>
      `${dayBefore ? 'في اليوم السابق للرقم القياسي' : 'في يوم الرقم القياسي نفسه'} ${be(a)} ${a.label} ${by(c)} عادةً مقارنةً بأيام التمرين الأخرى.`,
  },
  /** Under a bar: the metric on the days it was higher or lower than usual. */
  barOf: (label: string, word: string) => `${label} ${word}`,
  words: {
    higher: 'أعلى',
    lower: 'أقل',
    longer: 'أطول',
    shorter: 'أقصر',
    later: 'أكثر تأخّراً',
    earlier: 'أبكر',
    more: 'أكثر',
    fewer: 'أقل',
  },
  groupLabels: {
    before: 'قبل',
    after: 'بعد',
    normal: 'أيام عادية',
    pr: 'أرقام قياسية',
    normalDay: 'يوم عادي',
    streak: 'متتالية',
  },
  orMore: (value: string) => `${value} أو أكثر`,
  lessThan: (value: string) => `أقل من ${value}`,
};
