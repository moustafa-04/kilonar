import { pick } from '@/core/i18n/language';
import type { MetricWords } from '@/core/modules/types';

type HealthMetric =
  | 'weight.residual'
  | 'weight.change'
  | 'nutrition.kcal'
  | 'nutrition.vsTarget'
  | 'nutrition.protein'
  | 'nutrition.carbs'
  | 'nutrition.fat'
  | 'digestion.bloat'
  | 'digestion.bowel'
  | 'sleep.minutes'
  | 'sleep.bedtime'
  | 'sleep.wake'
  | 'hr.resting'
  | 'recovery.score'
  | 'activity.steps';

/** How each health metric reads in a discovery's sentence. */
export const metricWords = pick<Record<HealthMetric, MetricWords>>({
  ar: {
    'weight.residual': { label: 'وزن الصباح مقارنةً باتجاهه', unit: 'كغ' },
    'weight.change': { label: 'تغيّر الوزن عن الصباح السابق', unit: 'كغ' },
    'nutrition.kcal': { label: 'السعرات', unit: 'سعرة', unitPlural: 'سعرات', agreement: 'feminine' },
    'nutrition.vsTarget': {
      label: 'السعرات مقارنةً بالهدف',
      unit: 'سعرة',
      unitPlural: 'سعرات',
      agreement: 'feminine',
      cut: { when: ['تكون سعراتك أقل من هدفك', 'تصل فيها سعراتك إلى هدفك أو تتجاوزه'], short: ['أقل من الهدف', 'الهدف أو أكثر'] },
    },
    'nutrition.protein': { label: 'البروتين', unit: 'غ' },
    'nutrition.carbs': { label: 'الكربوهيدرات', unit: 'غ', agreement: 'feminine' },
    'nutrition.fat': { label: 'الدهون', unit: 'غ', agreement: 'feminine' },
    'digestion.bloat': { label: 'النفخة', unit: 'درجة', unitPlural: 'درجات', agreement: 'feminine' },
    'digestion.bowel': { label: 'دخول الحمام', unit: '', binaryLabels: ['الأيام بدون حمام', 'أيام دخول الحمام'] },
    'sleep.minutes': { label: 'مدة النوم', unit: 'دقيقة', agreement: 'feminine' },
    'sleep.bedtime': { label: 'وقت النوم', unit: 'دقيقة' },
    'sleep.wake': { label: 'وقت الاستيقاظ', unit: 'دقيقة' },
    'hr.resting': { label: 'نبض الراحة', unit: 'ن/د' },
    'recovery.score': { label: 'درجة التعافي', unit: '', agreement: 'feminine' },
    'activity.steps': { label: 'الخطوات', unit: 'خطوة', unitPlural: 'خطوات', agreement: 'feminine' },
  },
  en: {
    'weight.residual': { label: 'morning weight against its trend', unit: 'kg' },
    'weight.change': { label: 'weight change since the morning before', unit: 'kg' },
    'nutrition.kcal': { label: 'calories', unit: 'kcal', agreement: 'plural' },
    'nutrition.vsTarget': {
      label: 'calories against your target',
      unit: 'kcal',
      agreement: 'plural',
      cut: { when: ['your calories are under your target', 'they reach it or go over'], short: ['Under target', 'Target or over'] },
    },
    'nutrition.protein': { label: 'protein', unit: 'g' },
    'nutrition.carbs': { label: 'carbs', unit: 'g', agreement: 'plural' },
    'nutrition.fat': { label: 'fat', unit: 'g' },
    'digestion.bloat': { label: 'bloating', unit: 'points' },
    'digestion.bowel': { label: 'bathroom visit', unit: '', binaryLabels: ['days without a bathroom visit', 'days with one'] },
    'sleep.minutes': { label: 'sleep', unit: 'min' },
    'sleep.bedtime': { label: 'bedtime', unit: 'min' },
    'sleep.wake': { label: 'wake-up time', unit: 'min' },
    'hr.resting': { label: 'resting heart rate', unit: 'bpm' },
    'recovery.score': { label: 'recovery score', unit: '' },
    'activity.steps': { label: 'steps', unit: '', agreement: 'plural' },
  },
});
