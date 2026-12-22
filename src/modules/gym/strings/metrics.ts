import { pick } from '@/core/i18n/language';
import type { MetricWords } from '@/core/modules/types';

type GymMetric =
  | 'training.trained'
  | 'training.performance'
  | 'training.sets'
  | 'training.duration'
  | 'training.startHour'
  | 'training.restDays'
  | 'training.pr';

/** How each training metric reads in a discovery's sentence. */
export const metricWords = pick<Record<GymMetric, MetricWords>>({
  ar: {
    'training.trained': { label: 'التمرين', unit: '', binaryLabels: ['أيام الراحة', 'أيام التمرين'] },
    'training.performance': { label: 'أداؤك في التمرين', unit: '%' },
    'training.sets': { label: 'عدد المجموعات', unit: 'مجموعة', unitPlural: 'مجموعات' },
    'training.duration': { label: 'مدة التمرين', unit: 'دقيقة', agreement: 'feminine' },
    'training.startHour': { label: 'ساعة بدء التمرين', unit: 'ساعة', agreement: 'feminine' },
    'training.restDays': {
      label: 'أيام الراحة قبل التمرين',
      unit: 'يوم',
      agreement: 'feminine',
      cut: { when: ['تتمرّن بلا يوم راحة قبله', 'يسبق التمرين فيها يوما راحة أو أكثر'], short: ['بلا يوم راحة', 'يومان أو أكثر'] },
    },
    'training.pr': { label: 'رقم قياسي', unit: '' },
  },
  en: {
    'training.trained': { label: 'training', unit: '', binaryLabels: ['rest days', 'training days'] },
    'training.performance': { label: 'training performance', unit: '%' },
    'training.sets': { label: 'sets per workout', unit: '', agreement: 'plural' },
    'training.duration': { label: 'workout length', unit: 'min' },
    'training.startHour': { label: 'training start time', unit: 'h' },
    'training.restDays': {
      label: 'rest days before training',
      unit: 'days',
      agreement: 'plural',
      cut: { when: ['you train without a rest day before it', 'two or more rest days come before training'], short: ['No rest day', '2 or more'] },
    },
    'training.pr': { label: 'a personal record', unit: '' },
  },
});
