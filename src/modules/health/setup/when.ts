import { daysBetween, type IsoDate } from '@/core/dates';
import { formatMonth, formatShortDate } from '@/core/i18n/format';

/** Nearer than this, a day can be named; further on only its month means anything. */
const NAMED_DAY_WITHIN = 60;

/** When something lies ahead, as exactly as it can be known: "12 شباط", "أيار 2027". */
export const whenText = (date: IsoDate, from: IsoDate): string =>
  daysBetween(from, date) <= NAMED_DAY_WITHIN ? formatShortDate(date) : formatMonth(date);
