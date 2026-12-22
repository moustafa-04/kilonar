import { addDays, type IsoDate } from '@/core/dates';

/**
 * Ramadan by the Umm al-Qura calendar: its first day and the day of Eid
 * al-Fitr. A local moon sighting can move either by a day, so the dates are
 * only defaults the Ramadan settings can change.
 */
export const RAMADAN_DATES: readonly { hijriYear: number; start: IsoDate; eid: IsoDate }[] = [
  { hijriYear: 1448, start: '2027-02-08', eid: '2027-03-09' },
  { hijriYear: 1449, start: '2028-01-28', eid: '2028-02-26' },
  { hijriYear: 1450, start: '2029-01-16', eid: '2029-02-14' },
  { hijriYear: 1451, start: '2030-01-05', eid: '2030-02-04' },
  { hijriYear: 1452, start: '2030-12-26', eid: '2031-01-24' },
  { hijriYear: 1453, start: '2031-12-16', eid: '2032-01-14' },
  { hijriYear: 1454, start: '2032-12-04', eid: '2033-01-03' },
  { hijriYear: 1455, start: '2033-11-23', eid: '2033-12-23' },
  { hijriYear: 1456, start: '2034-11-12', eid: '2034-12-12' },
  { hijriYear: 1457, start: '2035-11-01', eid: '2035-12-01' },
];

export interface RamadanDates {
  /** First and last day of fasting. */
  start: IsoDate;
  end: IsoDate;
}

/** The Ramadan running on `date`, or the next one; null past the table. */
export function ramadanAround(date: IsoDate): RamadanDates | null {
  const found = RAMADAN_DATES.find((r) => r.eid > date);
  return found ? { start: found.start, end: addDays(found.eid, -1) } : null;
}
