import type { AppModule } from '@/core/modules/types';
import { type Feature, FEATURES } from '@/core/settings/core-settings';
import { modules } from '@/modules';

import { cardsIn } from '../module-cards';
import { isTabShown, sectionHref, type SectionId, sectionLabel, sectionPath, sectionsOf, TAB_SECTIONS, type TabId } from '../sections';

const Empty = () => null;
const TABS = Object.keys(TAB_SECTIONS) as TabId[];
const SECTIONS = TABS.flatMap((tab) => TAB_SECTIONS[tab].map((s) => `${tab}.${s}` as SectionId));
const ids = (section: SectionId, features: readonly Feature[] = FEATURES) => cardsIn(modules, section, features).map((c) => c.id);

describe('cards by section', () => {
  test('a section takes its own cards from every module, in order', () => {
    const one: AppModule = {
      id: 'one',
      title: 'one',
      migrations: [],
      cards: [
        { id: 'b', order: 2, section: 'food.day', Component: Empty },
        { id: 'w', order: 1, section: 'body.weight', Component: Empty },
      ],
    };
    const two: AppModule = { id: 'two', title: 'two', migrations: [], cards: [{ id: 'a', order: 1, section: 'food.day', Component: Empty }] };
    expect(cardsIn([one, two], 'food.day', []).map((c) => c.id)).toEqual(['a', 'b']);
    expect(cardsIn([one, two], 'body.weight', []).map((c) => c.id)).toEqual(['w']);
    expect(cardsIn([one, two], 'gym.log', [])).toEqual([]);
  });

  test('every card is in a section that exists, once', () => {
    const cards = modules.flatMap((m) => m.cards ?? []);
    expect(cards.filter((c) => !SECTIONS.includes(c.section))).toEqual([]);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  });

  test('what a section is opened for comes first', () => {
    expect(ids('food.day').find((id) => id !== 'health.checkIn')).toBe('health.dailyTarget');
    expect(ids('body.weight')[0]).toBe('health.weight');
    // Measurements used to be at the very bottom of the body tab.
    expect(ids('body.tape')[0]).toBe('health.measurements');
    expect(ids('body.recovery')[0]).toBe('health.recovery');
    // Today's workout shows once it's in; before that, logging it and the briefing.
    expect(ids('gym.workout').slice(0, 3)).toEqual(['gym.logWorkout', 'gym.todayWorkout', 'health.preGym']);
  });

  test('what is turned off is nowhere: its cards, its section, its tab', () => {
    expect(ids('food.digestion', [])).toEqual([]);
    expect(sectionsOf('food', [])).not.toContain('digestion');
    expect(sectionsOf('food', ['digestion'])).toContain('digestion');
    expect(isTabShown('gym', [])).toBe(false);
    expect(isTabShown('gym', ['gym'])).toBe(true);
    for (const section of SECTIONS.filter((s) => s.startsWith('gym.'))) expect([section, ids(section, ['digestion', 'ramadan'])]).toEqual([section, []]);
  });

  test('no section piles up: six cards at most', () => {
    for (const section of SECTIONS) expect([section, ids(section).length <= 6]).toEqual([section, true]);
  });
});

describe('sections', () => {
  test('each has a name and opens on its tab', () => {
    for (const tab of TABS) for (const s of TAB_SECTIONS[tab]) expect(sectionLabel(tab, s)).toMatch(/[\u0620-\u064a]/);
    expect(sectionHref('body.tape')).toEqual({ pathname: '/body', params: { section: 'tape' } });
    expect(sectionPath('home.week')).toBe('/today?section=week');
  });
});
