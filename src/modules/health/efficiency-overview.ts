import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadLiftSessions } from '@/core/modules/active-modules';

import { EFFICIENCY_WINDOW_DAYS, type EfficiencyResult, surplusEfficiency } from './logic/surplus-efficiency';
import { loadWeightOverview } from './weight-overview';

/** Lifts need a reference session up to 4 weeks before the window. */
const LIFT_HISTORY_DAYS = EFFICIENCY_WINDOW_DAYS + 28;

/** Null while losing or holding weight: there is no surplus to follow. */
export async function loadSurplusEfficiency(db: Db, date: IsoDate): Promise<EfficiencyResult | null> {
  const [weight, lifts] = await Promise.all([
    loadWeightOverview(db, date),
    loadLiftSessions(db, addDays(date, -LIFT_HISTORY_DAYS), date),
  ]);
  if (weight.program && weight.program.type !== 'bulk') return null;
  return surplusEfficiency(weight.energyTrend, weight.lastWeighIn?.date ?? null, lifts, date);
}
