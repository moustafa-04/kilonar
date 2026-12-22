import { addDays, daysBetween, isIsoDate, monthOf, startOfWeek, toIsoDate, weekdayOf } from '../dates';

describe('dates', () => {
  test('toIsoDate uses the local calendar day', () => {
    expect(toIsoDate(new Date(2026, 9, 3, 23, 59))).toBe('2026-10-03');
    expect(toIsoDate(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });

  test('addDays crosses months and years', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  test('daysBetween', () => {
    expect(daysBetween('2026-10-03', '2026-10-23')).toBe(20);
    expect(daysBetween('2026-10-23', '2026-10-03')).toBe(-20);
  });

  test('2026-10-03 (start of the bulk) is a Saturday', () => {
    expect(weekdayOf('2026-10-03')).toBe(6);
  });

  test('startOfWeek with Saturday or Monday weeks', () => {
    expect(startOfWeek('2026-10-03', 6)).toBe('2026-10-03');
    expect(startOfWeek('2026-10-09', 6)).toBe('2026-10-03');
    expect(startOfWeek('2026-10-10', 6)).toBe('2026-10-10');
    expect(startOfWeek('2026-10-10', 1)).toBe('2026-10-05');
  });

  test('isIsoDate rejects malformed and impossible dates', () => {
    expect(isIsoDate('2026-10-03')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-1-3')).toBe(false);
  });

  test('monthOf', () => {
    expect(monthOf('2026-10-24')).toEqual({ year: 2026, month: 10, day: 24 });
  });
});
