import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { TRAVEL, travelTargets } from './logic/travel';
import { loadPhasePlan } from './phase-plan-overview';
import { latestWeightOnOrBefore } from './repo/daily-log-repo';
import { ACTIVITY_DAY, DAILY_LOG } from './tables';

export interface TravelDay {
  name: string;
  /** The trip's last day and the days left, today included; null when open. */
  endDate: IsoDate | null;
  daysLeft: number | null;
  proteinTargetG: number;
  stepsTarget: number;
  /** Today so far, as synced. */
  proteinG: number | null;
  steps: number | null;
  /** The phase after the trip starts with a week at maintenance. */
  returnWeekNext: boolean;
}

export interface ReturnWeek {
  /** Days left of the week at maintenance, today included. */
  daysLeft: number | null;
  /** When the full deficit starts. */
  fullFrom: IsoDate | null;
}

export interface PlanMode {
  travel: TravelDay | null;
  returnWeek: ReturnWeek | null;
}

/** What the running plan step asks of the day: travelling (protein and steps only), or the week back after it. */
export async function loadPlanMode(db: Db, date: IsoDate): Promise<PlanMode> {
  const plan = await loadPhasePlan(db, date);
  const current = plan.current;
  const step = current?.step ?? null;
  if (!current || !step) return { travel: null, returnWeek: null };

  if (step.phaseKind === 'return') {
    return { travel: null, returnWeek: { daysLeft: current.daysLeft, fullFrom: plan.next?.step.startDate ?? null } };
  }
  if (step.phaseKind !== 'dietBreak') return { travel: null, returnWeek: null };

  const [weightKg, before, today] = await Promise.all([
    latestWeightOnOrBefore(db, date),
    db.all<{ steps: number }>(`SELECT steps FROM ${ACTIVITY_DAY} WHERE date >= ? AND date < ? AND steps IS NOT NULL`, [
      addDays(step.startDate, -TRAVEL.stepsLookbackDays),
      step.startDate,
    ]),
    db.first<{ protein_g: number | null; steps: number | null }>(
      `SELECT d.protein_g, a.steps FROM (SELECT ? AS date) x
       LEFT JOIN ${DAILY_LOG} d ON d.date = x.date LEFT JOIN ${ACTIVITY_DAY} a ON a.date = x.date`,
      [date],
    ),
  ]);
  if (weightKg === null) return { travel: null, returnWeek: null };
  const targets = travelTargets(weightKg, before.map((b) => b.steps));
  return {
    travel: {
      name: current.program.name,
      endDate: current.endDate,
      daysLeft: current.daysLeft,
      proteinTargetG: targets.proteinG,
      stepsTarget: targets.steps,
      proteinG: today?.protein_g ?? null,
      steps: today?.steps ?? null,
      returnWeekNext: plan.next?.step.phaseKind === 'return',
    },
    returnWeek: null,
  };
}
