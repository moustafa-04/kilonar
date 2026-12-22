/** 0 = Sunday … 6 = Saturday, same as `Date#getDay`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * A calendar day as 'YYYY-MM-DD' in the phone's local time zone. All day
 * arithmetic goes through UTC so daylight-saving changes never shift a day.
 */
export type IsoDate = string;

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toUtcMs(date: IsoDate): number {
  const match = ISO_DATE.exec(date);
  if (!match) throw new Error(`Invalid date "${date}", expected YYYY-MM-DD`);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function fromUtcMs(ms: number): IsoDate {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  return match !== null && fromUtcMs(toUtcMs(value)) === value;
}

/** The local calendar day of `date`. */
export function toIsoDate(date: Date): IsoDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function today(now: Date = new Date()): IsoDate {
  return toIsoDate(now);
}

/** Local midnight at the start of `date`, as an ISO instant (e.g. for Health Connect time ranges). */
export function startOfDayInstant(date: IsoDate): string {
  const { year, month, day } = monthOf(date);
  return new Date(year, month - 1, day).toISOString();
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

export function weekdayOf(date: IsoDate): Weekday {
  return new Date(toUtcMs(date)).getUTCDay() as Weekday;
}

/** The first day of the week containing `date`, for a week starting on `weekStartDay`. */
export function startOfWeek(date: IsoDate, weekStartDay: Weekday): IsoDate {
  const offset = (weekdayOf(date) - weekStartDay + 7) % 7;
  return addDays(date, -offset);
}

export function monthOf(date: IsoDate): { year: number; month: number; day: number } {
  const d = new Date(toUtcMs(date));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}
