import { addDays, type IsoDate, monthOf } from '@/core/dates';
import { formatDecimal } from '@/core/i18n/format';
import { Callout } from '@/core/ui/callout';
import { NumberRow } from '@/core/ui/number-row';
import { type Option, OptionList } from '@/core/ui/option-list';
import { AppText } from '@/core/ui/text';
import { Tiles } from '@/core/ui/tiles';

import { healthText } from '../../strings';
import type { ProgramType } from '../../types';
import { goalBlock, healthyRange } from '../../logic/healthy-weight';
import { type GoalProblem, kgPerWeek, PACES, readGoal, type SetupBody, suggestedGoalWeight } from '../draft';
import { setupText } from '../strings';
import { whenText } from '../when';

import { Part, Problem, type StepProps, StepTitle } from './parts';

const t = setupText.goal;
const ICONS: Record<ProgramType, Option<ProgramType>['icon']> = { cut: 'fire', maintain: 'scale-balance', bulk: 'arm-flex-outline' };
const PACE_TILES = PACES.map((value) => ({ value, label: t.paces[value] }));

export function GoalStep({ draft, set, problem, body, date }: StepProps<GoalProblem> & { body: SetupBody; date: IsoDate }) {
  const { year } = monthOf(date);
  const options = (['cut', 'maintain', 'bulk'] as const).map((value) => {
    const block = goalBlock(value, body, year);
    return { value, icon: ICONS[value], ...t.options[value], blocked: block && t.blocks[block] };
  });
  const type = draft.goal;
  return (
    <>
      <StepTitle title={t.title} />
      <OptionList
        options={options}
        value={type}
        onChange={(goal) => set(goal === type ? {} : { goal, goalWeightKg: suggestedGoalWeight(goal, body) })}
      />
      <Problem text={problem === 'goal' ? t.problems.goal : null} />
      {type === 'cut' || type === 'bulk' ? <Road type={type} draft={draft} set={set} problem={problem} body={body} date={date} /> : null}
    </>
  );
}

/** How far and how fast, and when that arrives. */
function Road({ type, draft, set, problem, body, date }: StepProps<GoalProblem> & { type: 'cut' | 'bulk'; body: SetupBody; date: IsoDate }) {
  const healthy = healthyRange(body.heightCm);
  const goal = readGoal(draft, body, monthOf(date).year);
  const reachable = typeof goal === 'object' ? goal : null;
  return (
    <>
      <NumberRow
        label={t.weight}
        hint={t.healthy(String(healthy.minKg), String(healthy.maxKg))}
        unit={healthText.kg}
        value={draft.goalWeightKg}
        onChange={(goalWeightKg) => set({ goalWeightKg })}
        // Said at once: the date under it is gone too.
        error={typeof goal === 'string' && goal !== 'goal' && (draft.goalWeightKg !== '' || problem !== null) ? t.problems[goal] : null}
      />
      <Part title={t.pace} hint={draft.pace === 'fast' ? (type === 'cut' ? t.fastCut : t.fastBulk) : null}>
        <Tiles label={t.pace} options={PACE_TILES} value={draft.pace} onChange={(pace) => set({ pace })} />
      </Part>
      {reachable ? (
        <Callout onPage label={t.perWeek(formatDecimal(Math.abs(kgPerWeek(body.weightKg, reachable)), 1, 1))}>
          {reachable.weeks === null ? null : t.arrival(whenText(addDays(date, Math.round(reachable.weeks * 7)), date))}
        </Callout>
      ) : null}
      {type === 'cut' && body.sex === 'female' ? (
        <AppText variant="caption" color="textMuted">
          {t.pregnancy}
        </AppText>
      ) : null}
    </>
  );
}
