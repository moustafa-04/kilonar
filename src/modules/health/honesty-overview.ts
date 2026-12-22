import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { listCheckIns } from './checkin';
import { loadDynamicTdee } from './dynamic-tdee';
import { type Accuracy, accuracyOf, energyChecks, type PaceCheck, paceCheck, type WeekCheck } from './logic/honesty';
import { programOn } from './logic/program';
import { settledFrom, trendLagDays } from './logic/tdee';
import { judgedFrom } from './logic/verdict';
import { listDailyKcal } from './repo/daily-log-repo';
import { healthSettings } from './settings';
import { loadWeightOverview } from './weight-overview';

export interface HonestyOverview {
  /** The last 4 check-in weeks the scale can already judge, oldest first. */
  weeks: WeekCheck[];
  /** Their average error, kcal a day (positive: the estimate was too high); null without any. */
  errorKcal: number | null;
  accuracy: Accuracy | null;
  pace: PaceCheck | null;
  /** How far the formulas alone were from the scale (the calibration factor); null before the first calibration. */
  factor: number | null;
}

/** How well the app's numbers matched what happened: the maintenance estimate, the pace forecast, the formulas. */
export async function loadHonesty(db: Db, date: IsoDate): Promise<HonestyOverview> {
  const [weight, checkIns, kcalByDate, settings, dynamic] = await Promise.all([
    loadWeightOverview(db, date),
    listCheckIns(db),
    listDailyKcal(db),
    healthSettings.load(db),
    loadDynamicTdee(db, date),
  ]);
  const weeks = energyChecks({
    checkIns,
    kcalByDate,
    trend: weight.energyTrend,
    lagDays: trendLagDays(settings.trendAlpha),
    date,
    // By the program the week ended in: one that began midweek unsettles that week too.
    settledFrom: (weekStart) => settledFrom(programOn(weight.programs, addDays(weekStart, 6))?.startDate),
  });
  const errorKcal = weeks.length > 0 ? weeks.reduce((s, w) => s + w.errorKcal, 0) / weeks.length : null;
  return {
    weeks,
    errorKcal,
    accuracy: errorKcal === null ? null : accuracyOf(errorKcal),
    pace: paceCheck(weight.energyTrend, date, (from) => {
      const program = programOn(weight.programs, from);
      return !program || from >= judgedFrom(program);
    }),
    factor: dynamic.factor,
  };
}
