import type { IsoDate, Weekday } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { coreSettings } from '@/core/settings/core-settings';

import { waterByDate, waterOn } from './logic/creatine';
import { programOn } from './logic/program';
import { computeTrend, type TrendPoint, type TrendRate, trendRate } from './logic/trend';
import { judgedFrom, type Verdict, verdictFor } from './logic/verdict';
import { listCreatineTrials } from './repo/creatine-repo';
import { listDailyKcal, listWeighIns } from './repo/daily-log-repo';
import { listMeasurements } from './repo/measurements-repo';
import { listPrograms } from './repo/programs-repo';
import { healthSettings } from './settings';
import type { Program, WeighIn } from './types';

/** Everything the weight screens show, computed once per change. */
export interface WeightOverview {
  date: IsoDate;
  weighIns: WeighIn[];
  /** One point per day through `date`. */
  trend: TrendPoint[];
  rate: TrendRate | null;
  /**
   * The same without creatine's water: what reads energy or fat from the scale
   * (TDEE, calorie target, surplus efficiency, the verdict) uses these. Equal
   * to the above when there's no trial.
   */
  energyTrend: TrendPoint[];
  energyRate: TrendRate | null;
  /** Weigh-ins without the creatine water: what fluctuations are judged on. */
  energyWeighIns: WeighIn[];
  /** Creatine water on `date`, kg. */
  waterKg: number;
  todayKg: number | null;
  /** The latest weigh-in before `date`: the default for today's entry. */
  previousKg: number | null;
  lastWeighIn: WeighIn | null;
  /** Trend change since the day before `date`. */
  trendChangeKg: number | null;
  programs: Program[];
  program: Program | null;
  /** Null without a pace, and while the program is too young for one (see `judgedFrom`). */
  verdict: Verdict | null;
  /** While the program's first weeks last: the day its pace starts to be judged. */
  judgedFrom: IsoDate | null;
  weekStartDay: Weekday;
}

export async function loadWeightOverview(db: Db, date: IsoDate): Promise<WeightOverview> {
  const [weighIns, programs, health, core] = await Promise.all([
    listWeighIns(db),
    listPrograms(db),
    healthSettings.load(db),
    coreSettings.load(db),
  ]);

  const trend = computeTrend(weighIns, health.trendAlpha, date);
  const rate = trendRate(trend);
  const water = await loadWater(db, weighIns);
  const withoutWater = water.size === 0 ? weighIns : weighIns.map((w) => ({ date: w.date, weightKg: w.weightKg - (water.get(w.date) ?? 0) }));
  const energyTrend = water.size === 0 ? trend : computeTrend(withoutWater, health.trendAlpha, date);
  const energyRate = water.size === 0 ? rate : trendRate(energyTrend);
  const program = programOn(programs, date);
  const judged = program ? judgedFrom(program) : null;
  const today = trend.at(-1);
  const yesterday = trend.at(-2);

  return {
    date,
    weighIns,
    trend,
    rate,
    energyTrend,
    energyRate,
    energyWeighIns: withoutWater,
    waterKg: waterOn(water, weighIns, date),
    todayKg: weighIns.find((w) => w.date === date)?.weightKg ?? null,
    previousKg: weighIns.filter((w) => w.date < date).at(-1)?.weightKg ?? null,
    lastWeighIn: weighIns.at(-1) ?? null,
    trendChangeKg: today?.date === date && yesterday ? today.trendKg - yesterday.trendKg : null,
    programs,
    program,
    verdict: program && energyRate && judged !== null && date >= judged ? verdictFor(program, energyRate.pctPerWeek) : null,
    judgedFrom: judged !== null && date < judged ? judged : null,
    weekStartDay: core.weekStartDay,
  };
}

/** Empty, with no further queries, for anyone who never ran a trial. */
async function loadWater(db: Db, weighIns: readonly WeighIn[]): Promise<Map<IsoDate, number>> {
  const trials = await listCreatineTrials(db);
  if (trials.length === 0) return new Map();
  const [kcalByDate, measurements] = await Promise.all([listDailyKcal(db), listMeasurements(db)]);
  const waists = measurements.flatMap((m) => (m.waistCm === null ? [] : [{ date: m.date, cm: m.waistCm, bowel: m.bowelState ?? null }]));
  return waterByDate(trials, weighIns, kcalByDate, waists);
}
