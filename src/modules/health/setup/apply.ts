import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { phoneWeekStart } from '@/core/i18n/language';
import { coreSettings, setFeature } from '@/core/settings/core-settings';
import { defineSettings } from '@/core/settings/define-settings';

import { listCheckIns, recalculateCheckIn } from '../checkin';
import type { Range } from '../logic/macros';
import { weeksToReach } from '../logic/projection';
import { KCAL_PER_KG } from '../logic/tdee';
import { loadNutritionView } from '../nutrition-view';
import { saveWeight } from '../repo/daily-log-repo';
import { getCurrentProgram, startProgram } from '../repo/programs-repo';
import { healthSettings } from '../settings';
import { healthText } from '../strings';
import type { ProgramType } from '../types';

import { programOf, type SetupBody, type SetupDay, type SetupDraft, type SetupGoal } from './draft';

/** Where the setup was left, in case the phone closes the app halfway (e.g. while installing Health Connect). */
export const setupSettings = defineSettings('setup', {
  draft: null as { answers: SetupDraft; step: number } | null,
});

/** Saves the answers and works out the first target from them. Doing it again after a change replaces the first. */
export async function applySetup(
  db: Db,
  { body, goal, day }: { body: SetupBody; goal: SetupGoal; day: SetupDay },
  date: IsoDate,
  now: Date = new Date(),
): Promise<void> {
  await healthSettings.save(db, 'sex', body.sex);
  await healthSettings.save(db, 'birthYear', body.birthYear);
  await healthSettings.save(db, 'heightCm', body.heightCm);
  await healthSettings.save(db, 'activityLevel', day.activityLevel);
  await healthSettings.save(db, 'trainingDaysPerWeek', day.trainingDays);
  if (phoneWeekStart !== null) await coreSettings.save(db, 'weekStartDay', phoneWeekStart);
  await saveWeight(db, date, body.weightKg, now);
  await startProgram(db, programOf(goal, body, healthText.programTypes[goal.type], date));
  await recalculateCheckIn(db, date, now);
}

/** The gym tab is for those who train; the rest find it in the settings. */
export const applyTraining = (db: Db, day: SetupDay): Promise<void> => setFeature(db, 'gym', day.trainingDays > 0);

export interface SetupPlan {
  type: ProgramType;
  kcal: number;
  tdee: number;
  /** The burn was worked out from the phone's own steps, not from the description of the day. */
  fromSteps: boolean;
  /** The target stopped at the least to eat without a doctor. */
  atMinimum: boolean;
  /** What the target really does, signed: slower than the pace asked for when it is at the minimum. */
  kgPerWeek: number;
  goalKg: number | null;
  arrival: IsoDate | null;
  macros: { proteinG: Range; carbsG: Range; fatG: Range } | null;
}

/** A date further away than this says nothing. */
const MAX_ARRIVAL_WEEKS = 156;

/** The first plan, read back for the last page of the setup. */
export async function loadSetupPlan(db: Db, date: IsoDate): Promise<SetupPlan | null> {
  const [[checkIn], program, nutrition] = await Promise.all([listCheckIns(db), getCurrentProgram(db), loadNutritionView(db, date)]);
  if (!checkIn?.kcalTarget || !checkIn.tdee || !program) return null;
  const weightKg = program.startWeightKg;
  const perWeek = ((checkIn.kcalTarget - checkIn.tdee) * 7) / KCAL_PER_KG;
  const weeks = program.goalWeightKg === null ? null : weeksToReach(weightKg, program.goalWeightKg, (perWeek / weightKg) * 100);
  return {
    type: program.type,
    kcal: checkIn.kcalTarget,
    tdee: checkIn.tdee,
    fromSteps: checkIn.tdeeSource === 'model',
    atMinimum: checkIn.notes.some((n) => n.kind === 'minimum'),
    kgPerWeek: perWeek,
    goalKg: program.goalWeightKg,
    arrival: weeks !== null && weeks <= MAX_ARRIVAL_WEEKS ? addDays(date, Math.round(weeks * 7)) : null,
    macros: nutrition.ranges,
  };
}

/** The app opens: the setup won't show again. */
export async function finishSetup(db: Db, now: Date = new Date()): Promise<void> {
  await setupSettings.save(db, 'draft', null);
  await coreSettings.save(db, 'setupDoneAt', now.toISOString());
}
