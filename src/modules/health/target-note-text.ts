import { formatDays, formatDecimal, formatInteger, formatSigned } from '@/core/i18n/format';

import type { TargetNote } from './logic/surplus';
import { healthText } from './strings';

const t = healthText.energy;
const signedKcal = (kcal: number) => formatSigned(Math.round(kcal / 10) * 10);

/** One reason behind the week's calorie target, as a sentence. */
export function targetNoteText(note: TargetNote): string {
  const n = t.notes;
  switch (note.kind) {
    case 'base':
      return n.base(signedKcal(note.kcal), formatDecimal(note.ratePct, 2, 3));
    case 'transition':
      return n.transition(formatDays(note.daysLeft));
    case 'measured':
      return n.measured;
    case 'rate':
      return n.rate(formatSigned(note.actualPct, 2), signedKcal(note.kcal));
    case 'rateOk':
      return note.outside
        ? n.rateNoise(formatSigned(note.actualPct, 2), note.outside === 'above')
        : n.rateOk(formatSigned(note.actualPct, 2));
    case 'waist':
      return n.waist(formatDecimal(note.cmPerMonth, 1, 1), signedKcal(note.kcal));
    case 'waistUnconfirmed':
      return n.waistUnconfirmed(formatDecimal(note.cmPerMonth, 1, 1));
    case 'bounded':
      return n.bounded(signedKcal(note.kcal));
    case 'floor':
      return n.floor;
    case 'first':
      return n.first;
    case 'minimum':
      return n.minimum(formatInteger(note.kcal));
    case 'underweight':
      return n.underweight;
    case 'capped':
      return n.capped(formatInteger(note.rawKcal), formatInteger(note.maxKcal));
    case 'confidence': {
      const head =
        note.marginKcal !== null
          ? n.measuredWell(t.confidence[note.level], formatInteger(Math.round(note.marginKcal / 10) * 10))
          : n.notMeasured;
      return [head, ...note.issues.map((issue) => t.issues[issue])].join(' ');
    }
    case 'calibration':
      return n.calibration(
        formatDecimal(note.observed, 2, 2),
        formatDecimal(note.previous, 2, 2),
        formatDecimal(note.factor, 2, 2),
      );
    case 'held':
      return n.held;
    case 'steady':
      return n.steady(formatInteger(note.rawKcal));
    case 'creatineWater':
      return n.creatineWater(formatDecimal(note.kg, 1, 1));
    case 'fluctuation':
      return n.fluctuation(note.direction, formatDecimal(note.kg, 1, 1), formatSigned(note.changeKcal), note.held);
  }
}
