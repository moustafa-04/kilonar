import { addDays, daysBetween, type IsoDate } from '@/core/dates';

/** A week runs from one check-in to the next. */
export const WEEK_DAYS = 7;
/** The day's number moves at most this share from the week's: no feast-then-fast. */
export const MAX_DAY_SHIFT = 0.1;
/** A day logged at under half the target is unfinished: counted as on target. */
const INCOMPLETE_SHARE = 0.5;

export interface DayBalance {
  /** Today's number. */
  targetKcal: number;
  /** The week's daily target, from the check-in. */
  weekKcal: number;
  /** Eaten over (+) or under (−) the week's target on the days before today. */
  balanceKcal: number;
  /** What today takes of it: negative is less food. */
  shiftKcal: number;
  /** What the 10% limit (or the floor) leaves uncorrected, if the remaining days keep to their numbers. */
  droppedKcal: number;
  /** Days left until the next check-in, today included. */
  daysLeft: number;
  /** Earlier days of the week without a complete log, counted as on target. */
  unknownDays: IsoDate[];
  /** Yesterday against the week's target, if it was logged and in this week. */
  yesterdayKcal: number | null;
  /** Today's base before the balance: the week's target, or a step on the way to it while a new phase settles in. */
  baseKcal: number;
}

const round10 = (kcal: number) => Math.round(kcal / 10) * 10;

/**
 * Today's calorie number: the week's target, moved by what was eaten over or
 * under it earlier in the week, spread over the days left so no single day has
 * to make up for it, and never more than 10% either way. The balance starts
 * again at each check-in: by then the check-in has read the scale, and carrying
 * it over would correct the same food twice. A new phase starting mid-week
 * starts it again too (`countFrom`): the days before were fed for the old one.
 * While a new phase settles in, each day's base is a step on the way from the
 * old target to the new one (`baseOn`), and the balance is kept against those.
 * Making up for earlier days never takes the number under `floorKcal`.
 */
export function dayBalance(
  weekStart: IsoDate,
  date: IsoDate,
  weekKcal: number,
  eaten: ReadonlyMap<IsoDate, number>,
  countFrom: IsoDate = weekStart,
  baseOn: (date: IsoDate) => number = () => weekKcal,
  floorKcal = 0,
): DayBalance {
  let balanceKcal = 0;
  const unknownDays: IsoDate[] = [];
  for (let d = countFrom > weekStart ? countFrom : weekStart; d < date; d = addDays(d, 1)) {
    const kcal = eaten.get(d);
    const base = baseOn(d);
    if (kcal === undefined || kcal < base * INCOMPLETE_SHARE) unknownDays.push(d);
    else balanceKcal += kcal - base;
  }
  const baseKcal = baseOn(date);
  const daysLeft = Math.max(1, daysBetween(date, addDays(weekStart, WEEK_DAYS - 1)) + 1);
  const limit = baseKcal * MAX_DAY_SHIFT;
  const room = Math.min(limit, Math.max(0, round10(baseKcal) - floorKcal));
  // `|| 0`: no -0 from an empty balance.
  const shiftKcal = round10(Math.max(-room, Math.min(limit, -balanceKcal / daysLeft))) || 0;
  const yesterday = addDays(date, -1);
  const yesterdayEaten = yesterday >= weekStart && yesterday >= countFrom ? eaten.get(yesterday) : undefined;
  return {
    targetKcal: round10(baseKcal) + shiftKcal,
    weekKcal,
    balanceKcal,
    shiftKcal,
    droppedKcal: balanceKcal + shiftKcal * daysLeft,
    daysLeft,
    unknownDays,
    yesterdayKcal:
      yesterdayEaten !== undefined && yesterdayEaten >= baseOn(yesterday) * INCOMPLETE_SHARE ? yesterdayEaten - baseOn(yesterday) : null,
    baseKcal,
  };
}
