import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadPlannedWorkout } from '@/core/modules/active-modules';
import type { WorkoutFocus } from '@/core/modules/types';

import { loadDailyTarget } from './daily-target-overview';
import { dayCarbTargetG, type PreGymBriefing, preGymBriefing } from './logic/pre-gym';
import { usualSodium } from './logic/sodium';
import { latestWeightOnOrBefore } from './repo/daily-log-repo';
import { healthSettings } from './settings';
import { ACTIVITY_DAY, DAILY_LOG } from './tables';

export interface PreGymOverview {
  /** There is recent training to know the usual days from. */
  scheduleKnown: boolean;
  /** A training day by the schedule, or because it was chosen today. */
  trainingDay: boolean;
  focus: WorkoutFocus | null;
  /** The focus was picked by hand today. */
  chosen: boolean;
  /** The workout usually done today, by its name in the log. */
  title: string | null;
  /** Minutes after midnight. */
  startMin: number | null;
  /** Today's workout is already in. */
  done: boolean;
  briefing: PreGymBriefing;
  /** When the food and steps last came in from Health Connect. */
  syncedAt: string | null;
}

/** Today so far against what a workout needs: carbs, sodium and steps, and the schedule's workout. */
export async function loadPreGym(db: Db, date: IsoDate, now: Date = new Date()): Promise<PreGymOverview> {
  const [plan, settings, target, weightKg, rows, steps] = await Promise.all([
    loadPlannedWorkout(db, date),
    healthSettings.load(db),
    loadDailyTarget(db, date),
    latestWeightOnOrBefore(db, date),
    db.all<{ date: string; carbs_g: number | null; sodium_mg: number | null }>(
      `SELECT date, carbs_g, sodium_mg FROM ${DAILY_LOG} WHERE date >= ? AND date <= ?`,
      [addDays(date, -14), date],
    ),
    db.first<{ steps: number | null }>(`SELECT steps FROM ${ACTIVITY_DAY} WHERE date = ?`, [date]),
  ]);
  const choice = settings.preGymChoice?.date === date ? settings.preGymChoice.focus : null;
  const todayRow = rows.find((r) => r.date === date);
  const sodiumByDate = new Map(rows.flatMap((r) => (r.sodium_mg === null ? [] : [[r.date, r.sodium_mg] as const])));
  const focus = choice === null ? (plan?.focus ?? null) : choice === 'rest' ? null : choice;
  const startMin = plan?.startMin ?? null;

  return {
    scheduleKnown: plan !== null,
    trainingDay: choice === null ? (plan?.trainingDay ?? false) : choice !== 'rest',
    focus,
    chosen: choice !== null,
    title: plan?.title ?? null,
    startMin,
    done: plan?.done ?? false,
    briefing: preGymBriefing({
      carbsG: todayRow?.carbs_g ?? null,
      sodiumMg: todayRow?.sodium_mg ?? null,
      usualSodiumMg: usualSodium(sodiumByDate, date),
      steps: steps?.steps ?? null,
      dayCarbsG: weightKg === null ? null : dayCarbTargetG(target.balance?.targetKcal ?? null, { weightKg, heightCm: settings.heightCm }),
      focus,
      minutesToStart: startMin === null ? null : startMin - (now.getHours() * 60 + now.getMinutes()),
    }),
    syncedAt: settings.hcLastSyncAt,
  };
}
