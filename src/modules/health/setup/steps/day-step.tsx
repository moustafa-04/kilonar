import { OptionList } from '@/core/ui/option-list';
import { Tiles } from '@/core/ui/tiles';

import { ACTIVITY_LEVELS } from '../../settings';
import type { DayProblem } from '../draft';
import { setupText } from '../strings';

import { Part, Problem, type StepProps, StepTitle } from './parts';

const t = setupText.day;
const ICONS = { sitting: 'seat', light: 'walk', active: 'account-hard-hat' } as const;
const OPTIONS = ACTIVITY_LEVELS.map((value) => ({ value, icon: ICONS[value], ...t.options[value] }));
const DAYS = [0, 1, 2, 3, 4, 5, 6, 7].map((value) => ({ value, label: String(value) }));

export function DayStep({ draft, set, problem }: StepProps<DayProblem>) {
  return (
    <>
      <StepTitle title={t.title} body={t.body} />
      <OptionList options={OPTIONS} value={draft.activity} onChange={(activity) => set({ activity })} />
      <Problem text={problem === 'activity' ? t.problems.activity : null} />
      <Part title={t.training} hint={draft.trainingDays === 0 ? t.noTraining : null}>
        <Tiles label={t.training} options={DAYS} value={draft.trainingDays} onChange={(trainingDays) => set({ trainingDays })} />
        <Problem text={problem === 'trainingDays' ? t.problems.trainingDays : null} />
      </Part>
    </>
  );
}
