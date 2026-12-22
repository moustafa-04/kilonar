import { addDays, daysBetween, type IsoDate, startOfWeek } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { coreSettings } from '@/core/settings/core-settings';

import { getCurrentTarget } from './checkin';
import { type DayBalance, dayBalance } from './logic/daily-target';
import { rampedKcal } from './logic/phase-plan';
import { macroTargets } from './logic/macros';
import { minimumKcal } from './logic/profile';
import { programOn } from './logic/program';
import { type SodiumLevel, sodiumLevel, usualSodium } from './logic/sodium';
import { loadMacroBody } from './macro-body';
import { latestWeightOnOrBefore } from './repo/daily-log-repo';
import { getProgramRamp } from './repo/phase-plan-repo';
import { listPrograms } from './repo/programs-repo';
import { healthSettings } from './settings';
import { DAILY_KNOWN, DAILY_LOG } from './tables';

export interface DailyTargetOverview {
  /** Null before the first check-in has set a target. */
  balance: DayBalance | null;
  /** Eaten today so far, as synced. */
  eatenKcal: number | null;
  proteinG: number | null;
  /** The least protein for the day (see macroTargets). */
  proteinMinG: number | null;
  /** Today's sodium so far against the usual. */
  sodium: SodiumLevel | null;
  /** A new phase settling in: today is day `day` of `days` on the way to its calories. */
  ramp: { day: number; days: number } | null;
}

/** The usual sodium needs two weeks before today, besides this week's food. */
const HISTORY_DAYS = 21;

export async function loadDailyTarget(db: Db, date: IsoDate): Promise<DailyTargetOverview> {
  const [core, settings, body, target, weightKg, rows, programs] = await Promise.all([
    coreSettings.load(db),
    healthSettings.load(db),
    loadMacroBody(db),
    getCurrentTarget(db, date),
    latestWeightOnOrBefore(db, date),
    db.all<{ date: string; kcal: number | null; protein_g: number | null; sodium_mg: number | null }>(
      // Today as it stands; the days before only when all their food is there.
      `SELECT date, kcal, protein_g, sodium_mg FROM ${DAILY_KNOWN} WHERE date >= ? AND date < ?
       UNION ALL SELECT date, kcal, protein_g, sodium_mg FROM ${DAILY_LOG} WHERE date = ?`,
      [addDays(date, -HISTORY_DAYS), date, date],
    ),
    listPrograms(db),
  ]);
  const eaten = new Map(rows.flatMap((r) => (r.kcal === null ? [] : [[r.date, r.kcal] as const])));
  const sodiumByDate = new Map(rows.flatMap((r) => (r.sodium_mg === null ? [] : [[r.date, r.sodium_mg] as const])));
  const todayRow = rows.find((r) => r.date === date);
  const program = programOn(programs, date);
  const ramp = program ? await getProgramRamp(db, program.id) : null;
  const rampDay = ramp && program ? daysBetween(program.startDate, date) + 1 : null;
  const settling = ramp !== null && program !== null && rampDay !== null && rampDay < ramp.days;
  const baseOn = (d: IsoDate) =>
    target === null ? 0 : settling && program ? rampedKcal({ fromKcal: ramp.fromKcal, days: ramp.days, startDate: program.startDate }, target, d) : target;
  const balance = target === null ? null : dayBalance(startOfWeek(date, core.weekStartDay), date, target, eaten, program?.startDate, baseOn, minimumKcal(settings.sex));

  return {
    balance,
    eatenKcal: todayRow?.kcal ?? null,
    proteinG: todayRow?.protein_g ?? null,
    proteinMinG: weightKg !== null && balance !== null ? macroTargets({ ...body, weightKg }, balance.targetKcal).proteinG.min : null,
    sodium: todayRow?.sodium_mg != null ? sodiumLevel(todayRow.sodium_mg, usualSodium(sodiumByDate, date)) : null,
    ramp: settling && ramp && rampDay !== null ? { day: rampDay, days: ramp.days } : null,
  };
}
