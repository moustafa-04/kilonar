import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import type { AppModule, BriefItem } from '@/core/modules/types';
import type { Feature } from '@/core/settings/core-settings';

import { isSectionShown } from './sections';

/** The brief stays a glance: the day's number and the two most pressing things. */
export const BRIEF_LINES = 3;

/** Every module's brief lines for `date`, most important first, at most three; none about a part of the app that is off. */
export async function loadBrief(db: Db, modules: readonly AppModule[], date: IsoDate, features: readonly Feature[]): Promise<BriefItem[]> {
  const lists = await Promise.all(modules.map((m) => m.brief?.load(db, date) ?? []));
  return lists
    .flat()
    .filter((item) => isSectionShown(item.section, features))
    .sort((a, b) => b.priority - a.priority)
    .slice(0, BRIEF_LINES);
}

/** Tables any module's brief reads, so the card refreshes when one changes. */
export const briefTables = (modules: readonly AppModule[]): string[] => [...new Set(modules.flatMap((m) => m.brief?.tables ?? []))];
