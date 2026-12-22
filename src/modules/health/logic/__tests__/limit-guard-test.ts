import { addDays } from '@/core/dates';

import { cleanWaistOn, exclusionOf, LIMIT_RULES, limitStatus, saltDays, streakThrough, type WaistReading } from '../limit-guard';

const DATE = '2026-11-23';

describe('salty mornings', () => {
  const usualDays = () => {
    const map = new Map<string, number>();
    for (let d = '2026-11-08'; d <= '2026-11-21'; d = addDays(d, 1)) map.set(d, 2500);
    return map;
  };

  test('40% over the usual the day before: the next morning is left out; 36% over is not', () => {
    const salty = usualDays().set('2026-11-22', 3500);
    expect([...saltDays(salty, [])]).toEqual(['2026-11-23']);
    expect([...saltDays(usualDays().set('2026-11-22', 3400), [])]).toEqual([]);
  });

  test("the fluctuation guard's call counts too: a rise it put down to a salty day two days back", () => {
    // 5,000 mg is high whatever the usual; the guard looks two days back.
    const sodium = usualDays().set('2026-11-21', 5000).set('2026-11-22', 2500);
    expect(saltDays(sodium, [{ date: DATE, residualKg: 0.8 }]).has(DATE)).toBe(true);
    expect(saltDays(sodium, [{ date: DATE, residualKg: 0.1 }]).has(DATE)).toBe(false);
  });

  test('a usual needs 5 days of sodium: without it nothing is called salty', () => {
    expect([...saltDays(new Map([['2026-11-22', 9000]]), [])]).toEqual([]);
  });

  test('why a reading is left out', () => {
    const unreliable = new Map([[DATE, ['sick' as const]]]);
    expect(exclusionOf(DATE, new Set([DATE]), unreliable, 'bloated')).toEqual(['salt', 'bloated', 'unreliable']);
    expect(exclusionOf(DATE, new Set(), new Map(), 'relaxed')).toEqual([]);
    expect(exclusionOf(DATE, new Set(), new Map(), null)).toEqual([]);
  });
});

describe('the clean waist', () => {
  const r = (date: string, cm: number, state: WaistReading['state'] = 'relaxed'): WaistReading => ({ date, cm, state });

  test('ب. a bloated 92 never reaches it: two clean 89s average 89, and two of three is not enough to alert', () => {
    const readings = [r('2026-11-20', 89), r('2026-11-22', 89), r('2026-11-23', 92, 'bloated')];
    const clean = readings.filter((w) => exclusionOf(w.date, new Set(), new Map(), w.state).length === 0);
    expect(cleanWaistOn(clean, DATE)).toEqual({ cm: 89, date: '2026-11-21', count: 2, recentWorth: 2, enough: false });
  });

  test('the last three clean ones, an unmarked (older) measurement weighing half', () => {
    const w = cleanWaistOn([r('2026-10-01', 80), r('2026-11-15', 90, null), r('2026-11-18', 92), r('2026-11-21', 92)], DATE);
    expect(w?.cm).toBeCloseTo((45 + 92 + 92) / 2.5);
    expect(w).toMatchObject({ count: 3, recentWorth: 2.5, enough: false });
  });

  test('after the bathroom counts in full even unmarked; before it half, never halved twice', () => {
    const tape = (date: string, cm: number, state: WaistReading['state'], bowel: WaistReading['bowel']): WaistReading => ({ date, cm, state, bowel });
    expect(cleanWaistOn([tape('2026-11-21', 90, null, 'after')], DATE)?.recentWorth).toBe(1);
    expect(cleanWaistOn([tape('2026-11-21', 90, 'relaxed', 'before')], DATE)?.recentWorth).toBe(0.5);
    expect(cleanWaistOn([tape('2026-11-21', 90, null, 'before')], DATE)?.recentWorth).toBe(0.5);
    const w = cleanWaistOn([tape('2026-11-18', 90, 'relaxed', 'after'), tape('2026-11-21', 93, 'relaxed', 'before')], DATE);
    expect(w?.cm).toBeCloseTo(91);
  });

  test('three clean in the last 10 days: enough; older ones still average in but do not count toward it', () => {
    expect(cleanWaistOn([r('2026-11-14', 90), r('2026-11-18', 90), r('2026-11-22', 90)], DATE)?.enough).toBe(true);
    expect(cleanWaistOn([r('2026-11-13', 90), r('2026-11-18', 90), r('2026-11-22', 90)], DATE)).toMatchObject({ cm: 90, recentWorth: 2, enough: false });
    expect(cleanWaistOn([r('2026-11-24', 90)], DATE)).toBeNull();
  });
});

describe('when to say it', () => {
  test('days in a row through today', () => {
    const at = new Set(['2026-11-19', '2026-11-20', '2026-11-22', '2026-11-23']);
    expect(streakThrough(DATE, (d) => at.has(d))).toBe(2);
    expect(streakThrough(DATE, () => true, 7)).toBe(7);
  });

  const base = { arrival: null, enough: true, holdUntil: null, date: DATE };
  const soon = { kind: 'on' as const, date: addDays(DATE, 10), weeks: 10 / 7 };
  const far = { kind: 'on' as const, date: addDays(DATE, 40), weeks: 40 / 7 };

  test('ج. 5 days in a row: confirmed; fewer, or heading there within 3 weeks: the gentle heads-up; further: nothing', () => {
    expect(limitStatus({ ...base, streakDays: LIMIT_RULES.persistDays })).toBe('confirmed');
    expect(limitStatus({ ...base, streakDays: 4 })).toBe('near');
    expect(limitStatus({ ...base, streakDays: 0, arrival: soon })).toBe('near');
    expect(limitStatus({ ...base, streakDays: 0, arrival: far })).toBe('clear');
  });

  test('close but without 3 clean waists in 10 days: not enough data instead of an alert', () => {
    expect(limitStatus({ ...base, streakDays: 9, enough: false })).toBe('insufficient');
    expect(limitStatus({ ...base, streakDays: 0, arrival: far, enough: false })).toBe('clear');
  });

  test('د. kept on by hand through today: held, whatever the numbers; from the day after: back to normal', () => {
    expect(limitStatus({ ...base, streakDays: 9, holdUntil: DATE })).toBe('held');
    expect(limitStatus({ ...base, streakDays: 9, holdUntil: addDays(DATE, -1) })).toBe('confirmed');
  });
});
