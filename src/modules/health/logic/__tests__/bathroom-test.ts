import { addDays } from '@/core/dates';

import type { DigestionDay } from '../../types';
import { bathroomStats, bowelStateOf } from '../bathroom';
import { DIGESTION_RULES } from '../rules';

const TO = '2027-01-31';
const day = (ago: number, over: Partial<DigestionDay>): DigestionDay => ({
  date: addDays(TO, -ago),
  bloat: null,
  bowel: null,
  visit: null,
  consistency: null,
  complete: null,
  tags: [],
  otherText: null,
  supplements: {},
  ...over,
});

test('the readings against the visit: before it, after it, or unknown', () => {
  expect(bowelStateOf({ bowel: true, visit: 'beforeWeighing' })).toBe('after');
  expect(bowelStateOf({ bowel: true, visit: 'afterWeighing' })).toBe('before');
  expect(bowelStateOf({ bowel: false, visit: null })).toBe('before');
  expect(bowelStateOf({ bowel: true, visit: null })).toBeNull();
  expect(bowelStateOf({ bowel: null, visit: null })).toBeNull();
});

describe('the last 30 days', () => {
  test('nothing logged is unknown everywhere, never zero visits', () => {
    expect(bathroomStats([], TO)).toMatchObject({
      week: { visits: 0, answered: 0 },
      perWeek: null,
      longestGap: null,
      bloatAvg: null,
      bloatDays: 0,
    });
  });

  test('visits a week come from answered days only', () => {
    const days = [day(0, { bowel: true }), day(1, { bowel: false }), day(2, { bowel: true }), day(5, { bloat: 2 }), day(9, { bowel: true })];
    const stats = bathroomStats(days, TO);
    expect(stats.week).toEqual({ visits: 2, answered: 3 });
    expect(stats).toMatchObject({ visits: 3, answered: 4, perWeek: null });

    const full = Array.from({ length: 14 }, (_, i) => day(i, { bowel: i % 2 === 0 }));
    expect(bathroomStats(full, TO).perWeek).toBeCloseTo(3.5);
  });

  test('the longest run of "no" days; an unanswered day ends it', () => {
    const days = [
      ...[1, 2].map((i) => day(i, { bowel: false })),
      day(3, { bloat: 3 }),
      ...[4, 5].map((i) => day(i, { bowel: false })),
      day(6, { bowel: true }),
      ...[10, 11, 12].map((i) => day(i, { bowel: false })),
      day(40, { bowel: false }),
    ];
    expect(bathroomStats(days, TO).longestGap).toEqual({ days: 3, from: addDays(TO, -12), to: addDays(TO, -10) });
    // Without the longer one: two runs of two, never a five across the unanswered day.
    expect(bathroomStats(days.slice(0, 6), TO).longestGap?.days).toBe(2);
  });

  test('mean bloating counts a zero and leaves unscored days out', () => {
    const stats = bathroomStats([day(0, { bloat: 0 }), day(1, { bloat: 5 }), day(2, { bowel: true }), day(29, { bloat: 4 }), day(30, { bloat: 5 })], TO);
    expect(stats).toMatchObject({ bloatAvg: 3, bloatDays: 3, bloatMax: 5, highBloatDays: 2 });
    expect(DIGESTION_RULES.highBloat).toBe(4);
  });
});
