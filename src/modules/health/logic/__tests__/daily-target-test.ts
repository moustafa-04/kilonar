import { addDays, type IsoDate } from '@/core/dates';

import { dayBalance } from '../daily-target';

const SATURDAY = '2026-11-07'; // The check-in day: the week runs Saturday to Friday.
const day = (n: number) => addDays(SATURDAY, n);
const WEEK = 2900;
const eaten = (...kcal: (number | null)[]) => {
  const map = new Map<IsoDate, number>();
  kcal.forEach((k, i) => k !== null && map.set(day(i), k));
  return map;
};

describe("today's number", () => {
  test('on plan: the week\'s target itself', () => {
    expect(dayBalance(SATURDAY, day(0), WEEK, new Map())).toMatchObject({ targetKcal: 2900, shiftKcal: 0, daysLeft: 7 });
    expect(dayBalance(SATURDAY, day(2), WEEK, eaten(2900, 2900))).toMatchObject({ targetKcal: 2900, balanceKcal: 0 });
  });

  test('eating over is spread over the days left, not put on tomorrow alone', () => {
    // 400 over on Saturday and Sunday each is 800, over 5 days left: 160 a day.
    const b = dayBalance(SATURDAY, day(2), WEEK, eaten(3300, 3300));
    expect(b).toMatchObject({ balanceKcal: 800, daysLeft: 5, shiftKcal: -160, targetKcal: 2740, droppedKcal: 0 });
  });

  test('eating under adds it back the same way', () => {
    const b = dayBalance(SATURDAY, day(3), WEEK, eaten(2500, 2600, 2700));
    expect(b).toMatchObject({ balanceKcal: -900, daysLeft: 4, shiftKcal: 230, targetKcal: 3130 });
  });

  test('never more than 10% either way: no feast-then-fast', () => {
    const feast = dayBalance(SATURDAY, day(5), WEEK, eaten(2900, 2900, 2900, 2900, 5900));
    expect(feast.shiftKcal).toBe(-290);
    expect(feast.targetKcal).toBe(2610);
    // 3000 over, 2 days left at most 290 each: 2420 isn't made up this week.
    expect(feast.droppedKcal).toBe(3000 - 580);
  });

  test('making up for a big day stops at the least anyone should eat', () => {
    const target = 1540;
    const b = dayBalance(SATURDAY, day(1), target, eaten(3500), SATURDAY, () => target, 1500);
    expect(b).toMatchObject({ shiftKcal: -40, targetKcal: 1500 });
    // Upwards it has the usual room.
    expect(dayBalance(SATURDAY, day(1), target, eaten(800), SATURDAY, () => target, 1500).targetKcal).toBeGreaterThan(target);
    // A week that is at the least already moves nowhere down.
    expect(dayBalance(SATURDAY, day(1), 1500, eaten(3500), SATURDAY, () => 1500, 1500).targetKcal).toBe(1500);
  });

  test('the last day takes what is left of the week, within the limit', () => {
    const b = dayBalance(SATURDAY, day(6), WEEK, eaten(2900, 2900, 2900, 2900, 2900, 3100));
    expect(b).toMatchObject({ daysLeft: 1, shiftKcal: -200, targetKcal: 2700 });
  });

  test('days without a complete log count as on target, and are named', () => {
    // Nothing on Saturday; 900 on Sunday is an unfinished log, not a fast.
    const b = dayBalance(SATURDAY, day(3), WEEK, eaten(null, 900, 3200));
    expect(b.unknownDays).toEqual([day(0), day(1)]);
    expect(b.balanceKcal).toBe(300);
  });

  test("yesterday's difference, only within this week", () => {
    expect(dayBalance(SATURDAY, day(2), WEEK, eaten(2900, 3350)).yesterdayKcal).toBe(450);
    expect(dayBalance(SATURDAY, day(0), WEEK, new Map([[day(-1), 3500]])).yesterdayKcal).toBeNull();
  });

  test('last week does not carry over: the check-in already read the scale', () => {
    const lastWeek = new Map([
      [day(-2), 4000],
      [day(-1), 4000],
    ]);
    expect(dayBalance(SATURDAY, day(0), WEEK, lastWeek)).toMatchObject({ balanceKcal: 0, targetKcal: 2900 });
  });
});
