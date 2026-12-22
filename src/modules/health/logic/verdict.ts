import { addDays, type IsoDate } from '@/core/dates';

import type { Program } from '../types';
import { SURPLUS_SETTLE_DAYS } from './surplus';

/**
 * How the actual rate compares with the program's target band.
 * The meaning depends on the program: losing faster than a cut's band is
 * "too fast", while gaining more slowly than a bulk's band is "too slow".
 */
export type Verdict = 'on_track' | 'too_fast' | 'too_slow' | 'gaining' | 'losing';

/**
 * The first day a program's pace is judged. Its first weeks mostly move water
 * and glycogen, so calling them too fast or too slow would be wrong either
 * way; the target waits as long before the scale may correct it.
 */
export function judgedFrom(program: Pick<Program, 'startDate'>): IsoDate {
  return addDays(program.startDate, SURPLUS_SETTLE_DAYS);
}

export function verdictFor(
  program: Pick<Program, 'type' | 'rateMinPct' | 'rateMaxPct'>,
  pctPerWeek: number,
): Verdict {
  const below = pctPerWeek < program.rateMinPct;
  const above = pctPerWeek > program.rateMaxPct;
  if (!below && !above) return 'on_track';
  switch (program.type) {
    case 'bulk':
      return below ? 'too_slow' : 'too_fast';
    case 'cut':
      return below ? 'too_fast' : 'too_slow';
    case 'maintain':
      return below ? 'losing' : 'gaining';
  }
}
