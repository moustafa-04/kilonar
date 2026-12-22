import { Pill, type PillTone } from '@/core/ui/pill';

import type { Verdict } from '../logic/verdict';
import { healthText } from '../strings';

const VERDICT_TONES: Record<Verdict, PillTone> = {
  on_track: 'success',
  too_fast: 'warning',
  too_slow: 'warning',
  gaining: 'warning',
  losing: 'warning',
};

/** Whether the weight is moving as the program wants. */
export function VerdictPill({ verdict }: { verdict: Verdict }) {
  return <Pill label={healthText.verdicts[verdict]} tone={VERDICT_TONES[verdict]} />;
}
