import type { Db } from '@/core/db/types';
import { loadFeatures } from '@/core/settings/core-settings';

import type { MacroBody } from './logic/macros';
import { healthSettings } from './settings';

/** Height and training, for the day's protein, fat and carbs; the weight is the caller's own (today's, or a week's). */
export async function loadMacroBody(db: Db): Promise<Omit<MacroBody, 'weightKg'>> {
  const [settings, features] = await Promise.all([healthSettings.load(db), loadFeatures(db)]);
  return { heightCm: settings.heightCm, trains: settings.trainingDaysPerWeek > 0 || features.includes('gym') };
}
