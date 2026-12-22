import { addDays, type IsoDate } from '@/core/dates';

import { sodiumLevel, usualSodium } from '../sodium';

const DATE = '2026-11-20';

describe('sodium', () => {
  test('the usual is the median of the two weeks before, and needs 5 days', () => {
    const days = new Map<IsoDate, number>();
    [2800, 3000, 3100, 9000, 2900].forEach((mg, i) => days.set(addDays(DATE, -(i + 1)), mg));
    expect(usualSodium(days, DATE)).toBe(3000);
    days.delete(addDays(DATE, -1));
    expect(usualSodium(days, DATE)).toBeNull();
    // Today itself and days over two weeks back don't count.
    days.set(DATE, 1000);
    days.set(addDays(DATE, -15), 1000);
    expect(usualSodium(days, DATE)).toBeNull();
  });

  test('high above 5 g whatever the usual', () => {
    expect(sodiumLevel(5200, null)).toMatchObject({ high: true, extraMg: 0, waterKg: 0 });
    expect(sodiumLevel(5200, 5000).high).toBe(true);
  });

  test('or well above the usual, by at least 1 g', () => {
    expect(sodiumLevel(4300, 3000)).toMatchObject({ high: true, extraMg: 1300 });
    expect(sodiumLevel(4300, 3000).waterKg).toBeCloseTo(0.4);
    expect(sodiumLevel(3500, 3000).high).toBe(false);
    // 40% up, but only 600 mg.
    expect(sodiumLevel(2100, 1500).high).toBe(false);
  });
});
