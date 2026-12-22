import { listText } from '@/core/i18n/format';

import { formatTarget } from './format';
import type { Suggestion, WorkSet } from './logic/progression';
import { gymText } from './strings';

const t = gymText.next;

/** Every set's target; written once, with how many, when they're all the same. */
function setsText(sets: readonly WorkSet[]): { target: string; count: number | null } {
  const each = sets.map(formatTarget);
  return each.length > 1 && each.every((s) => s === each[0]) ? { target: each[0] ?? '', count: each.length } : { target: listText(each), count: null };
}

/** A suggestion in words: what to do, the numbers, and why. */
export function suggestionText({ step }: Suggestion): { action: string; target: string; why: string } {
  switch (step.kind) {
    case 'weight':
      return { action: t.weight, target: formatTarget(step), why: t.why.weight };
    case 'reps':
      return { action: t.reps, target: formatTarget(step), why: t.why.reps };
    case 'repeat': {
      const { target, count } = setsText(step.sets);
      const action = step.reason === 'finish' ? t.finish : t.repeat;
      return { action: count === null ? action : t.times(action, count), target, why: t.why[step.reason] };
    }
  }
}
