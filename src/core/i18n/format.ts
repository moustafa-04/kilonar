import { type IsoDate, monthOf, weekdayOf } from '@/core/dates';

import { coreText } from './strings';

/** Left-to-right mark: keeps "+0.3" or "-1.2" from being reordered to "0.3+" inside Arabic text. */
const LRM = '\u200e';

/** Western digits, fixed decimals, no "-0". */
export function formatNumber(value: number, decimals = 0): string {
  const text = value.toFixed(decimals);
  return Number(text) === 0 ? (0).toFixed(decimals) : text;
}

/** At least `minDecimals`, at most `maxDecimals`: 75 → "75.0", 74.55 → "74.55", 74.50 → "74.5". */
export function formatDecimal(value: number, minDecimals: number, maxDecimals: number): string {
  let text = formatNumber(value, maxDecimals);
  const decimals = () => text.length - text.indexOf('.') - 1;
  while (text.includes('.') && decimals() > minDecimals && text.endsWith('0')) text = text.slice(0, -1);
  return text.endsWith('.') ? text.slice(0, -1) : text;
}

/** "1,850" is eighteen hundred and fifty; "0,125" and "75,3" have a decimal comma. */
const THOUSANDS = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/;

/**
 * Reads a number typed on any keyboard: Arabic-Indic digits (٧٥٫٣),
 * Persian digits, "," or "٫" as the decimal separator, and thousands set
 * apart by "," or "٬". Null if not a number.
 */
export function parseDecimal(input: string): number | null {
  const normalized = input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .replace(/,/g, (comma, _at: number, all: string) => (THOUSANDS.test(all) ? '' : '.'));
  return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : null;
}

/** Always shows the sign, e.g. "+0.3" / "-0.2" / "0.0", safe inside RTL text. */
export function formatSigned(value: number, decimals = 0): string {
  const text = formatNumber(value, decimals);
  if (Number(text) === 0) return text;
  return LRM + (value > 0 ? `+${text}` : text);
}

/** Whole number with thousands separators: 8532 → "8,532". */
export function formatInteger(value: number): string {
  return formatNumber(value, 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 445 minutes → "7 س 25 د" / "7 h 25 min", 540 → "9 س". */
export function formatDuration(minutes: number): string {
  const { hours, minutes: min } = coreText.units;
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} ${min}`;
  return m === 0 ? `${h} ${hours}` : `${h} ${hours} ${m} ${min}`;
}

/** Local time of an ISO instant, 24-hour: "07:05". */
export function formatTime(instant: string): string {
  const d = new Date(instant);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const monthName = (month: number) => coreText.months[month - 1] ?? '';

/** e.g. "السبت 24 تشرين الأول" / "Saturday, 24 October". */
export function formatDayLong(date: IsoDate): string {
  const { month, day } = monthOf(date);
  return coreText.dates.long(coreText.weekdays[weekdayOf(date)], day, monthName(month));
}

/** The same beside a title: "السبت 24 تشرين الأول" / "Sat, 24 Oct". */
export function formatDayBrief(date: IsoDate): string {
  const { month, day } = monthOf(date);
  return coreText.dates.brief(coreText.weekdays[weekdayOf(date)] ?? '', day, monthName(month));
}

/** e.g. "24 تشرين الأول 2026" / "24 October 2026". */
export function formatDate(date: IsoDate): string {
  const { year, month, day } = monthOf(date);
  return coreText.dates.full(day, monthName(month), year);
}

/** e.g. "24 تشرين الأول" / "24 Oct". */
export function formatShortDate(date: IsoDate): string {
  const { month, day } = monthOf(date);
  return coreText.dates.short(day, monthName(month));
}

/** e.g. "أيار 2027" / "May 2027". */
export function formatMonth(date: IsoDate): string {
  const { year, month } = monthOf(date);
  return `${monthName(month)} ${year}`;
}

/** The words for a count: Arabic has its own for one and two, a plural for 3 to 10, and another form from 11. */
export interface CountWords {
  /** With the number in it: "يوم واحد", "1 day". */
  one: string;
  two: string;
  /** Without it: "أيام", "يوماً". */
  few: string;
  many: string;
}

/** 3 days as people say it: يوم واحد، يومان، 3 أيام، 11 يوماً. */
export function formatCount(count: number, words: CountWords): string {
  if (count === 1) return words.one;
  if (count === 2) return words.two;
  return `${formatInteger(count)} ${count >= 3 && count <= 10 ? words.few : words.many}`;
}

export const formatDays = (count: number): string => formatCount(count, coreText.counts.day);

export const formatWeeks = (count: number): string => formatCount(count, coreText.counts.week);

/** The parts that have something to say, as one list: "الكتف، الصدر" / "Shoulders, chest". */
export function listText(parts: readonly (string | null | undefined | false)[]): string {
  return parts.filter((p): p is string => typeof p === 'string' && p !== '').join(coreText.comma);
}
