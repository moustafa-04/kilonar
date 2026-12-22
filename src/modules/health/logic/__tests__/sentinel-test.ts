import { addDays } from '@/core/dates';

import { sentinel, type SentinelDay } from '../sentinel';

const DATE = '2026-11-22';

/** 20 ordinary days: resting HR 54 and 7.5 h of sleep, then today and yesterday as given. */
function days(yesterday: Partial<SentinelDay> = {}, today: Partial<SentinelDay> = {}): SentinelDay[] {
  const list: SentinelDay[] = [];
  for (let i = 21; i >= 2; i--) list.push({ date: addDays(DATE, -i), restingHr: 54, sleepMin: 450 });
  list.push({ date: addDays(DATE, -1), restingHr: 54, sleepMin: 450, ...yesterday });
  list.push({ date: DATE, restingHr: 54, sleepMin: 450, ...today });
  return list;
}
const level = (yesterday: Partial<SentinelDay>, today: Partial<SentinelDay>) => {
  const s = sentinel(days(yesterday, today), DATE);
  return s.ok ? [s.level, s.cause] : null;
};

describe('the nervous-system sentinel', () => {
  test('within 2 bpm of the normal and a normal night: calm, with the readings against the 14 days before', () => {
    const s = sentinel(days({}, { restingHr: 56, sleepMin: 440 }), DATE);
    expect(s).toMatchObject({ ok: true, level: 'calm', cause: null, today: { restingHr: 56, rhrDelta: 2, sleepDeltaMin: -10 } });
    expect(s.ok && s.baseline).toEqual({ restingHr: 54, sleepMin: 450 });
    expect(s.ok && s.rhrSeries).toHaveLength(14);
  });

  test('3 or 4 bpm above: strained', () => {
    expect(level({}, { restingHr: 57 })).toEqual(['strained', 'rhr']);
    expect(level({}, { restingHr: 58 })).toEqual(['strained', 'rhr']);
  });

  test('5 above on one day only: strained; two days running: alarm', () => {
    expect(level({}, { restingHr: 59 })).toEqual(['strained', 'rhr']);
    expect(level({ restingHr: 59 }, { restingHr: 60 })).toEqual(['alarm', 'rhr']);
  });

  test('two nights over an hour short: strained; one is not enough', () => {
    expect(level({ sleepMin: 380 }, { sleepMin: 385 })).toEqual(['strained', 'sleep']);
    expect(level({}, { sleepMin: 380 })).toEqual(['calm', null]);
  });

  test('a raised resting HR with a short night: alarm', () => {
    expect(level({}, { restingHr: 57, sleepMin: 380 })).toEqual(['alarm', 'both']);
  });

  test("today's resting HR not in yet: yesterday's stands in, with last night's sleep", () => {
    const s = sentinel(days({ restingHr: 58 }, { restingHr: null, sleepMin: 440 }), DATE);
    expect(s).toMatchObject({ ok: true, level: 'strained', today: { date: addDays(DATE, -1), restingHr: 58, sleepMin: 440 } });
  });

  test('a calm verdict claims no more than what came in', () => {
    const calm = (yesterday: Partial<SentinelDay>, today: Partial<SentinelDay>) => {
      const s = sentinel(days(yesterday, today), DATE);
      return s.ok ? [s.level, s.calm, s.yesterday] : s.needDays;
    };
    expect(calm({}, {})).toEqual(['calm', 'both', false]);
    expect(calm({}, { sleepMin: 380 })).toEqual(['calm', 'shortNight', false]);
    // Last night's sleep is in and this morning's heart rate isn't, then neither.
    expect(calm({}, { restingHr: null })).toEqual(['calm', 'both', true]);
    expect(calm({}, { restingHr: null, sleepMin: null })).toEqual(['calm', 'yesterday', true]);
    // Nothing raised: no calm to explain.
    expect(calm({}, { restingHr: 58 })).toEqual(['strained', null, false]);
  });

  test('a watch that never measures sleep: the heart rate alone, without a normal for sleep', () => {
    const s = sentinel(days().map((d) => ({ ...d, sleepMin: null })), DATE);
    expect(s).toMatchObject({ ok: true, level: 'calm', calm: 'heart', baseline: { restingHr: 54, sleepMin: null }, sleepSeries: [] });
  });

  test('a watch left off since the day before yesterday: no verdict, unless the nights speak for themselves', () => {
    const off = { restingHr: null, sleepMin: null };
    expect(sentinel(days(off, off), DATE)).toEqual({ ok: false, needDays: 0 });
    expect(sentinel(days({ restingHr: null }, { restingHr: null }), DATE)).toEqual({ ok: false, needDays: 0 });
    expect(level({ restingHr: null, sleepMin: 380 }, { restingHr: null, sleepMin: 385 })).toEqual(['strained', 'sleep']);
  });

  test('under 14 days of resting HR: how many more it needs', () => {
    expect(sentinel(days().slice(-10), DATE)).toEqual({ ok: false, needDays: 5 });
    expect(sentinel([], DATE)).toEqual({ ok: false, needDays: 14 });
  });
});
