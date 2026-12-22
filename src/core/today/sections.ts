import type { Href } from 'expo-router';

import { coreText } from '@/core/i18n/strings';
import type { Feature } from '@/core/settings/core-settings';

/**
 * The tabs, and the sections each is split into, in order. A section holds
 * about a screen of cards, so nothing is more than two taps and a glance
 * away. In RTL the first section sits on the right.
 */
export const TAB_SECTIONS = {
  home: ['day', 'week', 'reports', 'discoveries'],
  food: ['day', 'quality', 'digestion', 'needs'],
  body: ['weight', 'tape', 'recovery', 'plan'],
  gym: ['workout', 'strength', 'volume', 'records', 'log'],
} as const;

export type TabId = keyof typeof TAB_SECTIONS;
export type SectionOf<T extends TabId> = (typeof TAB_SECTIONS)[T][number];
/** A place in the app: 'body.tape', 'gym.strength'… */
export type SectionId = { [T in TabId]: `${T}.${SectionOf<T>}` }[TabId];

/** Tabs and sections that show only while a feature is on. */
const TAB_FEATURES: Partial<Record<TabId, Feature>> = { gym: 'gym' };
const SECTION_FEATURES: Partial<Record<SectionId, Feature>> = { 'food.digestion': 'digestion' };

export function isTabShown(tab: TabId, features: readonly Feature[]): boolean {
  const feature = TAB_FEATURES[tab];
  return feature === undefined || features.includes(feature);
}

/** Whether a section is there to open: its own feature and its tab's are on. */
export function isSectionShown(id: SectionId, features: readonly Feature[]): boolean {
  const feature = SECTION_FEATURES[id];
  return isTabShown(id.split('.')[0] as TabId, features) && (feature === undefined || features.includes(feature));
}

/** The tab's sections, without those whose feature is off. */
export function sectionsOf<T extends TabId>(tab: T, features: readonly Feature[]): SectionOf<T>[] {
  const all: readonly SectionOf<T>[] = TAB_SECTIONS[tab];
  return all.filter((section) => isSectionShown(`${tab}.${section}` as SectionId, features));
}

export const TAB_ROUTES = { home: '/today', food: '/food', body: '/body', gym: '/gym' } as const satisfies Record<TabId, string>;

/** The section's name on its tab's bar. */
export function sectionLabel<T extends TabId>(tab: T, section: SectionOf<T>): string {
  return (coreText.sections[tab] as Record<string, string>)[section] ?? section;
}

/** Opens a tab on one of its sections. */
export function sectionHref(id: SectionId): Href {
  const [tab, section] = id.split('.') as [TabId, string];
  return { pathname: TAB_ROUTES[tab], params: { section } };
}

/** The same as a plain path, for notifications. */
export function sectionPath(id: SectionId): string {
  const [tab, section] = id.split('.') as [TabId, string];
  return `${TAB_ROUTES[tab]}?section=${section}`;
}

/** The logging sheet, open on one form. */
export const logHref = (item: string): Href => ({ pathname: '/log', params: { item } });
export const logPath = (item: string): string => `/log?item=${item}`;
