import { today } from '@/core/dates';
import type { Db } from '@/core/db/types';
import type { BodyProfile } from '@/core/modules/types';

import { healthSettings } from './settings';
import { loadWeightOverview } from './weight-overview';

/** Sex and trend weight for other modules; null before the first weigh-in. */
export async function loadBodyProfile(db: Db): Promise<BodyProfile | null> {
  const [overview, settings] = await Promise.all([loadWeightOverview(db, today()), healthSettings.load(db)]);
  if (overview.trend.length === 0) return null;
  return { sex: settings.sex, weights: overview.trend.map((p) => ({ date: p.date, kg: p.trendKg })) };
}
