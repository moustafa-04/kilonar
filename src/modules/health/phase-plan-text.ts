import { listText } from '@/core/i18n/format';

import type { PlanStep } from './logic/phase-plan';
import { healthText } from './strings';
import type { PhaseKind } from './types';

const t = healthText.phasePlan;

/** The phase's name, or "Maintenance" for the gap after one. */
export function stepName(step: Pick<PlanStep, 'kind' | 'phase'>): string {
  return step.kind === 'gap' ? t.gapName : step.phase.name;
}

/** Its name and kind: "Summer, Fat loss"; the kind alone when it's named after it. */
export function phaseTitle(p: { name: string; kind: PhaseKind }): string {
  const kind = t.kinds[p.kind];
  return p.name.trim() === kind ? kind : listText([p.name, kind]);
}
