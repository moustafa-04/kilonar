import { CalculationMethod, CalculationParameters, Coordinates, HighLatitudeRule, PrayerTimes as AdhanTimes } from 'adhan';

import { type IsoDate, monthOf } from '@/core/dates';

/**
 * How Fajr and Maghrib are worked out: each authority's sun angle for Fajr,
 * and the minutes (or angle) some add after sunset. The minute offsets then
 * match the local mosque's calendar.
 */
export const PRAYER_METHODS = [
  'mwl',
  'ummAlQura',
  'egyptian',
  'jordan',
  'dubai',
  'morocco',
  'jafari',
  'turkey',
  'france',
  'northAmerica',
  'southeastAsia',
] as const;
export type PrayerMethod = (typeof PRAYER_METHODS)[number];

/** Methods the library doesn't have, as the Aladhan API lists them: angles in degrees, Maghrib by minutes or an angle after sunset. */
function custom(fajrAngle: number, ishaAngle: number, maghrib: { minutes?: number; angle?: number } = {}): CalculationParameters {
  const params = new CalculationParameters('Other', fajrAngle, ishaAngle, 0, maghrib.angle);
  params.methodAdjustments = { ...params.methodAdjustments, maghrib: maghrib.minutes ?? 0 };
  return params;
}

const PARAMETERS: Record<PrayerMethod, () => CalculationParameters> = {
  mwl: () => CalculationMethod.MuslimWorldLeague(),
  ummAlQura: () => CalculationMethod.UmmAlQura(),
  egyptian: () => CalculationMethod.Egyptian(),
  jordan: () => custom(18, 18, { minutes: 5 }),
  dubai: () => CalculationMethod.Dubai(),
  morocco: () => custom(19, 17, { minutes: 5 }),
  jafari: () => custom(16, 14, { angle: 4 }),
  turkey: () => CalculationMethod.Turkey(),
  france: () => custom(12, 12),
  northAmerica: () => CalculationMethod.NorthAmerica(),
  southeastAsia: () => CalculationMethod.Singapore(),
};

/** Where the times are worked out for, and how. */
export interface PrayerPlace {
  latitude: number;
  longitude: number;
  /** Hours from UTC on that date (summer time included). */
  utcOffsetHours: number;
  method: PrayerMethod;
  /** Minutes added to match a local calendar (negative is earlier). */
  fajrOffsetMin: number;
  maghribOffsetMin: number;
}

export interface PrayerTimes {
  /** Minutes after local midnight. */
  fajrMin: number;
  maghribMin: number;
}

const DAY_MIN = 24 * 60;
const fix = (a: number, b: number) => ((a % b) + b) % b;

/**
 * Fajr and Maghrib on a date at a place, offline, with the adhan library
 * (the sun's position; Maghrib at sunset), in minutes after the place's local
 * midnight, offsets included.
 */
export function prayerTimes(date: IsoDate, place: PrayerPlace): PrayerTimes {
  const { year, month, day } = monthOf(date);
  const params = PARAMETERS[place.method]();
  const coordinates = new Coordinates(place.latitude, place.longitude);
  // Far north the sun never gets that low in summer: Fajr is then a share of the night.
  params.highLatitudeRule = HighLatitudeRule.recommended(coordinates);
  const times = new AdhanTimes(coordinates, new Date(year, month - 1, day), params);
  // adhan's instants are absolute: read them on the place's clock.
  const localMin = (instant: Date) => fix(Math.round(instant.getTime() / 60000 + place.utcOffsetHours * 60), DAY_MIN);
  return {
    fajrMin: localMin(times.fajr) + place.fajrOffsetMin,
    maghribMin: localMin(times.maghrib) + place.maghribOffsetMin,
  };
}

/** 1050 → "17:30". Minutes past midnight wrap to the next day's clock. */
export function clock(minutes: number): string {
  const m = fix(Math.round(minutes), DAY_MIN);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
