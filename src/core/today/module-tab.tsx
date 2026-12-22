import type { ReactNode } from 'react';

import { coreText } from '@/core/i18n/strings';

import { SectionCards } from './module-cards';
import { type SectionId, type SectionOf, TAB_SECTIONS, type TabId } from './sections';
import { TabScreen } from './tab-screen';

/** A tab made only of the modules' cards: eating, the body. */
export function ModuleTab<T extends TabId>({ tab }: { tab: T }) {
  const content = Object.fromEntries(
    TAB_SECTIONS[tab].map((section) => [section, <SectionCards key={section} section={`${tab}.${section}` as SectionId} />]),
  ) as Record<SectionOf<T>, ReactNode>;
  return <TabScreen tab={tab} title={coreText.tabs[tab]} content={content} />;
}
