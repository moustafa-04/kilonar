import { addDays, daysBetween, type IsoDate, startOfWeek } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { type CheckIn, getCheckIn, getCurrentTarget } from './checkin';
import { projectWeight, weeksToReach } from './logic/projection';
import { programOn } from './logic/program';
import { estimateTdee, settledFrom, type TdeeEstimate } from './logic/tdee';
import { listDailyKcal } from './repo/daily-log-repo';
import { plannedEndDate } from './repo/programs-repo';
import { healthSettings } from './settings';
import type { Program } from './types';
import { loadWeightOverview } from './weight-overview';

export interface EnergyOverview {
  /** Live TDEE through yesterday (today's eating isn't finished). */
  estimate: TdeeEstimate | null;
  /** This week's check-in snapshot. */
  checkIn: CheckIn | null;
  /** The calorie target in force today. */
  target: number | null;
  program: Program | null;
  trendKg: number | null;
  /** Where the trend lands at the program's planned end, at the middle of its band. */
  projectionEnd: { date: IsoDate; weightKg: number } | null;
  goal: { weightKg: number; weeks: number | null } | null;
}

export async function loadEnergyOverview(db: Db, date: IsoDate): Promise<EnergyOverview> {
  const [overview, kcalByDate, target, settings] = await Promise.all([
    loadWeightOverview(db, date),
    listDailyKcal(db),
    getCurrentTarget(db, date),
    healthSettings.load(db),
  ]);
  const checkIn = await getCheckIn(db, startOfWeek(date, overview.weekStartDay));
  const program = overview.program;
  const trendKg = overview.trend.at(-1)?.trendKg ?? null;
  const midRate = program ? (program.rateMinPct + program.rateMaxPct) / 2 : null;
  const end = program ? plannedEndDate(program) : null;

  return {
    estimate: estimateTdee(kcalByDate, overview.energyTrend, addDays(date, -1), {
      notBefore: settledFrom(programOn(overview.programs, addDays(date, -1))?.startDate),
      alpha: settings.trendAlpha,
    }),
    checkIn,
    target,
    program,
    trendKg,
    projectionEnd:
      end && end > date && trendKg !== null && midRate !== null
        ? { date: end, weightKg: projectWeight(trendKg, midRate, daysBetween(date, end) / 7) }
        : null,
    goal:
      program?.goalWeightKg != null && trendKg !== null && midRate !== null
        ? { weightKg: program.goalWeightKg, weeks: weeksToReach(trendKg, program.goalWeightKg, midRate) }
        : null,
  };
}
