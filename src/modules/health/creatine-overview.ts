import { addDays, type IsoDate, startOfWeek } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadLiftSets } from '@/core/modules/active-modules';
import { coreSettings } from '@/core/settings/core-settings';

import { computeCheckIn, getCheckIn } from './checkin';
import {
  type CreatineTrial,
  type CreatineVerdict,
  creatineVerdict,
  type Saturation,
  saturationOf,
  trialWater,
  type TrialWater,
  waistStatus,
  type WaistStatus,
  waterByDate,
  waterOn,
  type WaterSplit,
  waterSplit,
} from './logic/creatine';
import { comparePerformance, type PerformanceComparison } from './logic/creatine-performance';
import { insertCreatineTrial, listCreatineDoses, listCreatineTrials } from './repo/creatine-repo';
import { listDailyKcal, listWeighIns } from './repo/daily-log-repo';
import { listMeasurements } from './repo/measurements-repo';

export interface RunningTrial {
  trial: CreatineTrial;
  saturation: Saturation;
  waist: WaistStatus;
  /** The verdict or the water reading needs a waist measurement now. */
  waistDue: boolean;
  waterKg: number;
  split: WaterSplit | null;
  water: TrialWater | null;
  performance: PerformanceComparison | null;
  verdict: CreatineVerdict;
}

export interface CreatineOverview {
  date: IsoDate;
  /** The latest trial, running or ended. */
  latest: RunningTrial | null;
  /** On Today: before the first trial, during one, and for a while after one ended. */
  onToday: boolean;
}

const RECHECK_FROM_DAY = 7;
const VERDICT_WAIST_FROM_DAY = 15;
/** An ended trial's result stays on Today this long; later it's under Settings. */
const SHOW_ENDED_DAYS = 14;
/** The baseline, the same again before it for natural progress, and the gap between. */
const LIFT_HISTORY_DAYS = 80;

export async function loadCreatineOverview(db: Db, date: IsoDate): Promise<CreatineOverview> {
  const trials = await listCreatineTrials(db);
  const trial = trials.at(-1);
  if (!trial) return { date, latest: null, onToday: true };

  const [doses, weighIns, kcalByDate, measurements] = await Promise.all([
    listCreatineDoses(db),
    listWeighIns(db),
    listDailyKcal(db),
    listMeasurements(db),
  ]);
  const waists = measurements.flatMap((m) => (m.waistCm === null ? [] : [{ date: m.date, cm: m.waistCm, bowel: m.bowelState ?? null }]));
  const ended = trial.endDate !== null;
  const lastDay = trial.endDate !== null && trial.endDate < date ? trial.endDate : date;
  const planEnd = addDays(trial.startDate, 27);

  const saturation = saturationOf(trial, doses, date);
  const waist = waistStatus(trial, waists, date);
  const waterKg = waterOn(waterByDate(trials, weighIns, kcalByDate, waists), weighIns, date);
  const water = trialWater(trial, weighIns, kcalByDate, waists, lastDay);
  const compareTo = lastDay < planEnd ? lastDay : planEnd;
  const performance =
    saturation.saturatedOn === null
      ? null
      : comparePerformance(
          await loadLiftSets(db, addDays(trial.startDate, -LIFT_HISTORY_DAYS), compareTo),
          trial.startDate,
          saturation.saturatedOn,
          compareTo,
        );

  const day = saturation.dayNumber;
  const waistDue =
    !ended &&
    (waist.state === 'noBaseline' ||
      (waist.state === 'noRecheck' && day >= RECHECK_FROM_DAY) ||
      (day >= VERDICT_WAIST_FROM_DAY && (waist.latestDate === null || waist.latestDate < addDays(trial.startDate, 14))));

  return {
    date,
    latest: {
      trial,
      saturation,
      waist,
      waistDue,
      waterKg,
      split: waterSplit(trial, weighIns, waterKg, lastDay),
      water,
      performance,
      verdict: creatineVerdict({
        dayNumber: day,
        ended,
        adherencePct: saturation.adherencePct,
        saturatedOn: saturation.saturatedOn,
        water,
        performance,
      }),
    },
    onToday: trial.endDate === null || date <= addDays(trial.endDate, SHOW_ENDED_DAYS),
  };
}

/**
 * Starts a trial today, keeping the expenditure this week's plan is built on:
 * it has to come from before the water, and stay the same for the whole trial.
 */
export async function startCreatineTrial(db: Db, date: IsoDate, now: Date = new Date()): Promise<void> {
  const latest = (await listCreatineTrials(db)).at(-1);
  if (latest && latest.endDate === null) return;
  const weekStart = startOfWeek(date, (await coreSettings.load(db)).weekStartDay);
  const checkIn = (await getCheckIn(db, weekStart)) ?? (await computeCheckIn(db, weekStart, now));
  await insertCreatineTrial(db, { startDate: date, baselineTdee: checkIn.tdee, baselineSource: checkIn.tdeeSource }, now);
}
