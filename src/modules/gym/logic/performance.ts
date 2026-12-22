import { addDays, type IsoDate } from '@/core/dates';
import type { TrainingSignal } from '@/core/modules/types';

import { muscleOf } from '../catalog';
import type { Muscle } from '../muscles';

import { groupSeries, type Session } from './strength';

/** Big compound muscle groups: their lifts reflect fatigue better than isolation work. */
export const MAIN_MUSCLES: ReadonlySet<Muscle> = new Set(['chest', 'back', 'frontDelts', 'quads', 'hamstrings']);

const LOOKBACK_DAYS = 28;
const MIN_PRIOR_SESSIONS = 2;

/**
 * For each training day in [from, to]: the average, over its main lifts,
 * of that session's e1RM divided by the best of the same exercise on the
 * same machine in the 4 weeks before. 1.0 = at recent best.
 */
export function dailyPerformance(sessions: readonly Session[], from: IsoDate, to: IsoDate): TrainingSignal[] {
  const ratiosByDate = new Map<IsoDate, number[]>();
  const main = sessions.filter((s) => MAIN_MUSCLES.has(muscleOf(s.exercise)) && s.bestE1rm !== null);
  for (const series of groupSeries(main).values()) {
    for (const s of series) {
      if (s.date < from || s.date > to || s.bestE1rm === null) continue;
      const windowStart = addDays(s.date, -LOOKBACK_DAYS);
      const prior = series.filter((p) => p.date >= windowStart && p.date < s.date);
      if (prior.length < MIN_PRIOR_SESSIONS) continue;
      const best = Math.max(...prior.map((p) => p.bestE1rm ?? 0));
      if (best <= 0) continue;
      const list = ratiosByDate.get(s.date) ?? [];
      list.push(s.bestE1rm / best);
      ratiosByDate.set(s.date, list);
    }
  }
  return [...ratiosByDate.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, ratios]) => ({ date, index: ratios.reduce((s, r) => s + r, 0) / ratios.length, samples: ratios.length }));
}
