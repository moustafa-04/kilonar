import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { listCheckIns } from './checkin';
import {
  type DayFood,
  deviations,
  type Episode,
  episodeOn,
  type FluctuationCause,
  type GuardReplay,
  guardReplay,
  likelyCauses,
  type WeekVsTrend,
  weekVsTrend,
} from './logic/fluctuation';
import { saltyDayBehind, SODIUM_RISE_KG } from './logic/sodium';
import { healthSettings } from './settings';
import { DAILY_KNOWN } from './tables';
import { loadWeightOverview } from './weight-overview';

/** This morning's weight is up, and the day or two before held a lot of sodium. */
export interface SodiumRise {
  /** Above the line through the weeks before, kg. */
  riseKg: number;
  /** The salty day. */
  date: IsoDate;
  mg: number;
  usualMg: number | null;
  /** The water its extra sodium holds, kg. */
  waterKg: number;
}

export interface FluctuationOverview {
  episode: Episode | null;
  sodiumRise: SodiumRise | null;
  causes: FluctuationCause[];
  week: WeekVsTrend | null;
  guardOn: boolean;
}

/** The food the causes are sized from: the episode's days and the two weeks before them. */
const FOOD_DAYS = 30;

/**
 * This morning's weight against the line, and the salty day before it, if
 * both: a rise too small to be an episode still deserves its likely reason.
 */
function sodiumRiseOn(
  weighIns: readonly { date: IsoDate; weightKg: number }[],
  sodiumByDate: ReadonlyMap<IsoDate, number>,
  date: IsoDate,
): SodiumRise | null {
  const last = deviations(weighIns.filter((w) => w.date <= date && w.date >= addDays(date, -70))).at(-1);
  if (!last || daysBetween(last.date, date) > 1 || last.residualKg < SODIUM_RISE_KG) return null;
  const salty = saltyDayBehind(last.date, sodiumByDate);
  return salty
    ? { riseKg: last.residualKg, date: salty.date, mg: salty.level.mg, usualMg: salty.level.usualMg, waterKg: salty.level.waterKg }
    : null;
}

/** Today's fluctuation, if the scale shows one, and the sodium behind it. Everything here reads what's already logged. */
export async function loadFluctuation(db: Db, date: IsoDate): Promise<FluctuationOverview> {
  const [weight, settings, rows, checkIns] = await Promise.all([
    loadWeightOverview(db, date),
    healthSettings.load(db),
    db.all<{ date: string; kcal: number | null; carbs_g: number | null; sodium_mg: number | null }>(
      `SELECT date, kcal, carbs_g, sodium_mg FROM ${DAILY_KNOWN} WHERE date >= ? AND date <= ?`,
      [addDays(date, -FOOD_DAYS), date],
    ),
    listCheckIns(db),
  ]);
  const episode = episodeOn(weight.energyWeighIns, date);
  const week = weekVsTrend(weight.energyWeighIns.filter((w) => w.date <= date), date);
  const sodiumByDate = new Map(rows.flatMap((r) => (r.sodium_mg === null ? [] : [[r.date, r.sodium_mg] as const])));
  const sodiumRise = sodiumRiseOn(weight.energyWeighIns, sodiumByDate, date);
  if (!episode) return { episode, sodiumRise, causes: [], week, guardOn: settings.fluctuationGuardOn };

  const food = new Map<IsoDate, DayFood>(rows.map((r) => [r.date, { kcal: r.kcal, carbsG: r.carbs_g, sodiumMg: r.sodium_mg }]));
  const tdee = checkIns.find((c) => c.tdee !== null)?.tdee ?? null;
  return { episode, sodiumRise, causes: likelyCauses(episode, food, tdee), week, guardOn: settings.fluctuationGuardOn };
}

export interface FluctuationGuard {
  on: boolean;
  replay: GuardReplay;
}

/** The guard's switch, with what it would have done on the real past check-ins. */
export async function loadFluctuationGuard(db: Db, date: IsoDate): Promise<FluctuationGuard> {
  const [weight, checkIns, settings] = await Promise.all([loadWeightOverview(db, date), listCheckIns(db), healthSettings.load(db)]);
  return { on: settings.fluctuationGuardOn, replay: guardReplay(checkIns, weight.energyWeighIns) };
}
