import { addDays, type IsoDate } from '@/core/dates';

/** 1 g of sodium holds about 0.3 L of isotonic water (43.5 mmol ÷ 140 mmol/L). */
export const KG_PER_SODIUM_MG = 0.31 / 1000;
/** High whatever the usual: well over twice the 2 g a day guidelines aim for. */
export const HIGH_SODIUM_MG = 5000;
/** Or this much above the usual, and by at least 1 g. */
const HIGH_SHARE = 1.4;
const HIGH_EXTRA_MG = 1000;
const USUAL_DAYS = 14;
const MIN_USUAL_DAYS = 5;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** The usual day's sodium, from the 14 days before `date`; null with fewer than 5 of them. */
export function usualSodium(sodiumByDate: ReadonlyMap<IsoDate, number>, date: IsoDate): number | null {
  const values: number[] = [];
  for (let d = addDays(date, -USUAL_DAYS); d < date; d = addDays(d, 1)) {
    const mg = sodiumByDate.get(d);
    if (mg !== undefined) values.push(mg);
  }
  return values.length >= MIN_USUAL_DAYS ? median(values) : null;
}

export interface SodiumLevel {
  mg: number;
  usualMg: number | null;
  high: boolean;
  /** Above the usual, mg; 0 without a usual. */
  extraMg: number;
  /** The water that extra holds the next morning or two, kg. */
  waterKg: number;
}

export function sodiumLevel(mg: number, usualMg: number | null): SodiumLevel {
  const extraMg = usualMg === null ? 0 : Math.max(0, mg - usualMg);
  const high = mg >= HIGH_SODIUM_MG || (usualMg !== null && mg >= usualMg * HIGH_SHARE && extraMg >= HIGH_EXTRA_MG);
  return { mg, usualMg, high, extraMg, waterKg: extraMg * KG_PER_SODIUM_MG };
}

/** A rise on the scale this small is still worth explaining when the sodium was that high. */
export const SODIUM_RISE_KG = 0.3;
/** Its extra sodium must hold at least this much water to be named. */
const MIN_SODIUM_WATER_KG = 0.15;

/** The salty day behind a morning's weight: the day before or the one before that, whichever holds more water; null if neither. */
export function saltyDayBehind(date: IsoDate, sodiumByDate: ReadonlyMap<IsoDate, number>): { date: IsoDate; level: SodiumLevel } | null {
  return (
    [addDays(date, -1), addDays(date, -2)]
      .flatMap((d) => {
        const mg = sodiumByDate.get(d);
        return mg === undefined ? [] : [{ date: d, level: sodiumLevel(mg, usualSodium(sodiumByDate, d)) }];
      })
      .filter((s) => s.level.high && s.level.waterKg >= MIN_SODIUM_WATER_KG)
      .sort((a, b) => b.level.waterKg - a.level.waterKg)[0] ?? null
  );
}
