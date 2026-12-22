import { formatNumber } from '@/core/i18n/format';

import { type CarbSignal, MIN_CARB_DIFF_PCT } from './logic/carb-performance';
import { patternText } from './strings';

const t = patternText.carbs;

/** The carbs-and-performance finding as one sentence, for the Today card and the monthly report. */
export function carbSentence(s: CarbSignal): string {
  // Round the split to 5 g: "more than 245 g" reads better than "more than 243.6 g".
  const grams = formatNumber(Math.round(s.medianCarbsG / 5) * 5);
  const when = t.when(s.lag);
  const pct = formatNumber(Math.abs(s.perfDiffPct), 1);
  const sentence =
    s.perfDiffPct >= MIN_CARB_DIFF_PCT
      ? t.up(pct, grams, when)
      : s.perfDiffPct <= -MIN_CARB_DIFF_PCT
        ? t.down(pct, grams, when)
        : t.flat(grams, when);
  const volume =
    s.volumeDiffPct !== null && Math.abs(s.volumeDiffPct) >= MIN_CARB_DIFF_PCT
      ? ` ${t.volume(s.volumeDiffPct > 0, formatNumber(Math.abs(s.volumeDiffPct), 1))}`
      : '';
  return sentence + volume;
}
