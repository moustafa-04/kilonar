import { addDays } from '@/core/dates';

import {
  bedtimeReminderTime,
  minutesAfter18,
  monthRegularity,
  type NightTimes,
  recoveryByRegularity,
  regularityLevel,
  regularityScore,
  weekRegularity,
} from '../sleep-regularity';

const END = '2026-10-26';

/** Nights ending END, oldest first; bedtimes and wake-ups in minutes after 18:00. */
const nights = (bed: (number | null)[], wake?: number[]): NightTimes[] =>
  bed.flatMap((b, i) =>
    b === null ? [] : [{ date: addDays(END, i - bed.length + 1), bedMin: b, wakeMin: wake?.[i] ?? b + 480 }],
  );

describe('sleep regularity', () => {
  test('clock times as minutes after 18:00', () => {
    expect(minutesAfter18(new Date(2026, 9, 25, 23, 30).toISOString())).toBe(330);
    expect(minutesAfter18(new Date(2026, 9, 26, 1, 0).toISOString())).toBe(420);
    expect(minutesAfter18(new Date(2026, 9, 26, 8, 0).toISOString())).toBe(840);
  });

  test('score: ±15 min is perfect, ±60 min is 50, never below 0', () => {
    expect(regularityScore(0)).toBe(100);
    expect(regularityScore(15)).toBe(100);
    expect(regularityScore(60)).toBe(50);
    expect(regularityScore(300)).toBe(0);
    expect(regularityLevel(80)).toBe('regular');
    expect(regularityLevel(79)).toBe('fair');
    expect(regularityLevel(59)).toBe('irregular');
  });

  test('a steady week scores high and has no off night', () => {
    const w = weekRegularity(nights([360, 370, 355, 365, 360, 350, 362]), END);
    expect(w?.score).toBe(100);
    expect(w?.usualBed).toBe(360);
    expect(w?.usualWake).toBe(840);
    expect(w?.worst).toBeNull();
  });

  test('one very late night pulls the score down and is named', () => {
    const w = weekRegularity(nights([360, 360, 360, 540, 360, 360, 360]), END);
    expect(w?.score).toBeLessThan(60);
    expect(w?.worst).toMatchObject({ date: addDays(END, -3), bedMin: 540, offMin: 180 });
  });

  test('a late wake-up counts too', () => {
    const w = weekRegularity(nights([360, 360, 360, 360, 360, 360, 360], [840, 840, 840, 840, 840, 840, 1020]), END);
    expect(w?.score).toBeLessThan(80);
    expect(w?.worst).toMatchObject({ date: END, wakeMin: 1020 });
  });

  test('the bedtime reminder is half an hour earlier, on a 5-minute mark, across midnight', () => {
    expect(bedtimeReminderTime(360)).toEqual({ hour: 23, minute: 30 }); // usual 00:00
    expect(bedtimeReminderTime(432)).toEqual({ hour: 0, minute: 40 }); // usual 01:12
    expect(bedtimeReminderTime(0)).toEqual({ hour: 17, minute: 30 }); // usual 18:00
    expect(bedtimeReminderTime(387)).toEqual({ hour: 23, minute: 55 }); // usual 00:27 → 23:57
    expect(bedtimeReminderTime(390 - 1)).toEqual({ hour: 0, minute: 0 }); // usual 00:29 → 23:59, rounds past midnight
  });

  test('a month averages its whole weeks, counted back from its last day', () => {
    // Last week steady (100), the three before it with one very late night each.
    const steady = [360, 360, 360, 360, 360, 360, 360];
    const late = [360, 360, 360, 540, 360, 360, 360];
    const list = nights([...late, ...late, ...late, ...steady]);
    const month = monthRegularity(list, addDays(END, -27), END);
    expect(month?.weeks).toBe(4);
    const lateScore = weekRegularity(nights(late), END)?.score ?? 0;
    expect(month?.score).toBe(Math.round((100 + 3 * lateScore) / 4));
    // Under a week of month so far: nothing to report yet.
    expect(monthRegularity(list, addDays(END, -3), END)).toBeNull();
    expect(monthRegularity([], addDays(END, -27), END)).toBeNull();
  });

  test('fewer than 5 of the last 7 nights: no score', () => {
    expect(weekRegularity(nights([360, null, 360, null, 360, null, 360]), END)).toBeNull();
    expect(weekRegularity([], END)).toBeNull();
  });

  test('recovery after on-schedule nights vs off-schedule ones', () => {
    // 40 nights at 00:00 (360), every 4th one at 02:30 (510) with a worse recovery.
    const bed = Array.from({ length: 40 }, (_, i) => (i % 4 === 3 ? 510 : 360));
    const list = nights(bed);
    const recovery = new Map(list.map((n) => [n.date, n.bedMin === 510 ? 50 : 70]));
    const r = recoveryByRegularity(list, recovery, END);
    expect(r).toMatchObject({ onSchedule: 70, offSchedule: 50 });
    expect(r?.nOff).toBeGreaterThanOrEqual(5);
  });

  test('recovery link needs 5 nights on each side', () => {
    const list = nights(Array.from({ length: 40 }, () => 360));
    expect(recoveryByRegularity(list, new Map(list.map((n) => [n.date, 65])), END)).toBeNull();
  });
});
