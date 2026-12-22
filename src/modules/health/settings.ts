import type { IsoDate } from '@/core/dates';
import type { WorkoutFocus } from '@/core/modules/types';
import { defineSettings } from '@/core/settings/define-settings';

import type { CityId } from './logic/cities';
import type { PrayerMethod } from './logic/prayer-times';
import type { MealShares, RamadanMode } from './logic/ramadan';
import { RAMADAN_RULES } from './logic/rules';

export type Sex = 'male' | 'female';

/** A usual day outside training: mostly sitting, some walking, or on your feet. */
export const ACTIVITY_LEVELS = ['sitting', 'light', 'active'] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

export const healthSettings = defineSettings('health', {
  /** These three are asked in the first-run setup; the defaults only stand in until then. */
  heightCm: 170,
  sex: 'male' as Sex,
  /** For the BMR and workout-burn formulas (age = this year − birth year). */
  birthYear: 1995,
  /** What the first calorie estimate stands on, until the scale and the steps know better. */
  activityLevel: 'light' as ActivityLevel,
  trainingDaysPerWeek: 0,
  /** EMA smoothing for the trend weight: lower = smoother but slower to react. */
  trendAlpha: 0.1,
  /** Measure body every this many days. */
  measurementIntervalDays: 14,
  /** During a bulk, warn when the waist grows faster than this. */
  waistMaxCmPerMonth: 0.5,
  /** The weekly calorie target moves at most this much from last week's. */
  kcalMaxWeeklyChange: 150,
  /** Hold the weekly target through a sudden, possibly temporary move of the scale. */
  fluctuationGuardOn: false,
  /** Last successful Health Connect sync (ISO timestamp). */
  hcLastSyncAt: null as string | null,
  /** When the one-time import of older Health Connect history ran (ISO); null until then. */
  hcHistoryImportedAt: null as string | null,
  /** Last attempt that brought nothing (likely no history permission yet); retried weekly. */
  hcHistoryTriedAt: null as string | null,

  /** Creatine's extra water: null follows the running creatine trial, true or false is set by hand. */
  creatineWater: null as boolean | null,
  /** Today's workout picked by hand on the pre-gym card (or a rest day); only counts on its date. */
  preGymChoice: null as { date: IsoDate; focus: WorkoutFocus | 'rest' } | null,
  /**
   * The running phase kept on by hand until `until`: no alert to move to the next
   * phase before then, the numbers still shown. Only counts for that program.
   */
  phaseHold: null as { programId: number; until: IsoDate } | null,
  /** A planned phase reaches its calories over this many days (3 to 5). */
  phaseRampDays: 4,
  /** Lifts the strength guard follows, as their series (see LiftSession); null follows the main lifts trained most. */
  trackedLifts: null as string[] | null,
  /** Supplements counted on the digestion card; each one's effect is measured. */
  digestionSupplements: [] as string[],
  /** Ramadan mode: 'auto' follows the fasting days, 'on' is every night (fasts outside Ramadan too), 'off' never. */
  ramadanMode: 'auto' as RamadanMode,
  /** The day's calories and protein over iftar, the midnight meal and suhoor, in percent. */
  ramadanShares: { ...RAMADAN_RULES.shares } as MealShares,
  ramadanSuhoorProteinG: RAMADAN_RULES.suhoorProteinMinG as number,
  /** Water between the iftar and Fajr. */
  ramadanWaterMl: RAMADAN_RULES.waterTargetMl as number,
  /** The gym reminder, this long after the iftar on training days. */
  ramadanGymAfterMin: RAMADAN_RULES.gymAfterIftarMin as number,
  /** First and last day of fasting set by hand; null (or past) follows the Umm al-Qura calendar. */
  ramadanDates: null as { start: IsoDate; end: IsoDate } | null,
  /** The city iftar and Fajr are worked out for; null is the largest one on the phone's clock. */
  prayerCity: null as CityId | null,
  /** How they are worked out (null: as usual in that country), and minutes added to match the local calendar. */
  prayerMethod: null as PrayerMethod | null,
  fajrOffsetMin: 0,
  maghribOffsetMin: 0,
  /** Message of the last failed sync, cleared by the next successful one. */
  hcLastError: null as string | null,
});
