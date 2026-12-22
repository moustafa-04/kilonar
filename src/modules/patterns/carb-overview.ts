import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadLiftSessions, loadMetricSeries, loadTrainingSignals } from '@/core/modules/active-modules';
import { loadFeatures } from '@/core/settings/core-settings';

import { type CarbResult, carbPerformance, relativeVolumeByDay } from './logic/carb-performance';

const LOOKBACK_DAYS = 365;

/** Carbs vs training performance over the last year, for "this week's discovery"; null with the gym turned off. */
export async function loadCarbSignal(db: Db, date: IsoDate): Promise<CarbResult | null> {
  if (!(await loadFeatures(db)).includes('gym')) return null;
  const from = addDays(date, -LOOKBACK_DAYS);
  const [metrics, signals, lifts] = await Promise.all([
    // Through yesterday: today's food log is still incomplete.
    loadMetricSeries(db, ['nutrition.carbs'], addDays(from, -1), addDays(date, -1)),
    loadTrainingSignals(db, from, date),
    loadLiftSessions(db, from, date),
  ]);
  const perf = new Map(signals.map((s) => [s.date, s.index]));
  const volume = relativeVolumeByDay(lifts);
  const days = [...new Set([...perf.keys(), ...volume.keys()])]
    .sort()
    .map((d) => ({ date: d, perf: perf.get(d) ?? null, volume: volume.get(d) ?? null }));
  return carbPerformance(metrics.get('nutrition.carbs') ?? new Map(), days);
}
