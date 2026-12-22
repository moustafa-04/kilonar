import { getActiveModules } from '@/core/modules/active-modules';
import type { AppModule, SectionCard } from '@/core/modules/types';
import { type Feature, isShown } from '@/core/settings/core-settings';
import { useFeatures } from '@/core/settings/core-settings-context';

import type { SectionId } from './sections';

/** The cards every module puts in `section`, in `order`, without those whose feature is off. */
export function cardsIn(modules: readonly AppModule[], section: SectionId, features: readonly Feature[]): SectionCard[] {
  return modules
    .filter((m) => isShown(m, features))
    .flatMap((m) => m.cards ?? [])
    .filter((c) => c.section === section && isShown(c, features))
    .sort((a, b) => a.order - b.order);
}

/** One section's cards from every module; modules never import each other's. */
export function SectionCards({ section }: { section: SectionId }) {
  const features = useFeatures();
  return (
    <>
      {cardsIn(getActiveModules(), section, features).map(({ id, Component }) => (
        <Component key={id} />
      ))}
    </>
  );
}
