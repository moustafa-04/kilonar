import { View } from 'react-native';

import { NumberRow } from '@/core/ui/number-row';
import { Tiles } from '@/core/ui/tiles';

import { healthText } from '../../strings';
import type { BodyProblem } from '../draft';
import { setupText } from '../strings';

import { Problem, type StepProps, StepTitle } from './parts';

const t = setupText.about;
const SEXES = [
  { value: 'male', label: t.sexes.male, icon: 'human-male' },
  { value: 'female', label: t.sexes.female, icon: 'human-female' },
] as const;

export function AboutStep({ draft, set, problem }: StepProps<BodyProblem>) {
  const wrong = (...fields: BodyProblem[]) => (problem !== null && fields.includes(problem) ? t.problems[problem] : null);
  return (
    <>
      <StepTitle title={t.title} body={t.body} />
      <Tiles options={SEXES} value={draft.sex} onChange={(sex) => set({ sex })} />
      <Problem text={wrong('sex')} />
      <View>
        <NumberRow
          label={t.birthYear}
          value={draft.birthYear}
          maxLength={4}
          onChange={(birthYear) => set({ birthYear })}
          error={wrong('birthYear', 'tooYoung')}
        />
        <NumberRow
          label={t.height}
          unit={healthText.measurements.cm}
          value={draft.heightCm}
          onChange={(heightCm) => set({ heightCm })}
          error={wrong('height')}
        />
        <NumberRow
          label={t.weight}
          hint={t.weightHint}
          unit={healthText.kg}
          value={draft.weightKg}
          onChange={(weightKg) => set({ weightKg })}
          error={wrong('weight')}
        />
      </View>
    </>
  );
}
