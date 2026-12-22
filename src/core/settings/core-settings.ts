import type { Weekday } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { defineSettings } from './define-settings';

/**
 * Parts of the app a person can turn on or off. The gym is on for those who
 * train; the rest are extras, off until asked for. Turning one off only
 * hides it: its data stays.
 */
export const FEATURES = ['gym', 'digestion', 'strengthGoal', 'creatine', 'ramadan'] as const;
export type Feature = (typeof FEATURES)[number];

/** Settings shared by every module. */
export const coreSettings = defineSettings('core', {
  /** When the first-run setup was finished (ISO); null shows it. */
  setupDoneAt: null as string | null,
  /** First day of the week for weekly averages, check-ins and the review. 6 = Saturday; the setup takes the phone's. */
  weekStartDay: 6 as Weekday,
  features: ['gym'] as Feature[],
});

export async function loadFeatures(db: Db): Promise<readonly Feature[]> {
  return (await coreSettings.load(db)).features;
}

export async function setFeature(db: Db, feature: Feature, on: boolean): Promise<void> {
  const features = (await loadFeatures(db)).filter((f) => f !== feature);
  await coreSettings.save(db, 'features', on ? [...features, feature] : features);
}

/** What shows: everything without a feature of its own, and what is turned on. */
export const isShown = (item: { feature?: Feature }, features: readonly Feature[]): boolean =>
  item.feature === undefined || features.includes(item.feature);
