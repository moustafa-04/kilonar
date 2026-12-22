import { addDays } from '@/core/dates';

import { navyBodyFatPct, navyWaistCm, type Tape } from '../body-fat';
import { fatForecast, firstStop, weightArrival, weightForecast } from '../forecast';
import { projectWeight } from '../projection';

const DATE = '2026-11-09';
const END = '2027-01-22';
const bulk = { startWeightKg: 74.5, rateMinPct: 0.25, rateMaxPct: 0.5, goalWeightKg: 80 as number | null };

describe('when the weight gets somewhere', () => {
  test('a date at a steady pace, compounding', () => {
    // 76 → 80 at 0.4% a week: ln(80/76) / ln(1.004) = 12.85 weeks, 90 days.
    expect(weightArrival(76, 80, 0.4, true, DATE)).toEqual({ kind: 'on', date: addDays(DATE, 90), weeks: expect.closeTo(12.85, 2) });
  });

  test('already there, moving away, or more than two years off', () => {
    expect(weightArrival(80.2, 80, 0.4, true, DATE)).toEqual({ kind: 'reached' });
    expect(weightArrival(76, 80, -0.1, true, DATE)).toEqual({ kind: 'never' });
    expect(weightArrival(76, 80, 0.01, true, DATE)).toEqual({ kind: 'never' });
    expect(weightArrival(76, 72, -0.5, false, DATE)).toMatchObject({ kind: 'on' });
    expect(weightArrival(71.9, 72, -0.5, false, DATE)).toEqual({ kind: 'reached' });
  });
});

describe('the weight ahead', () => {
  test('at the planned end: the current pace, and the two ends of the band', () => {
    const f = weightForecast({ program: bulk, endDate: END, fromKg: 76, ratePct: 0.6, date: DATE });
    const weeks = 74 / 7;
    expect(f.end).toEqual({
      date: END,
      currentKg: projectWeight(76, 0.6, weeks),
      minKg: projectWeight(76, 0.25, weeks),
      maxKg: projectWeight(76, 0.5, weeks),
    });
    expect(f.end?.currentKg).toBeCloseTo(80.96, 1);
  });

  test('the goal weight: at the current pace, then the band with the faster end first', () => {
    const f = weightForecast({ program: bulk, endDate: END, fromKg: 76, ratePct: 0.4, date: DATE });
    expect(f.goal?.current).toMatchObject({ kind: 'on', date: addDays(DATE, 90) });
    const [fast, slow] = f.goal?.band ?? [];
    expect(fast).toMatchObject({ kind: 'on', weeks: expect.closeTo(10.28, 1) });
    expect(slow).toMatchObject({ kind: 'on', weeks: expect.closeTo(20.54, 1) });
  });

  test('no fresh pace: only the band; no goal or end set: neither', () => {
    const f = weightForecast({ program: bulk, endDate: END, fromKg: 76, ratePct: null, date: DATE });
    expect(f.end?.currentKg).toBeNull();
    expect(f.goal?.current).toBeNull();
    const bare = weightForecast({ program: { ...bulk, goalWeightKg: null }, endDate: null, fromKg: 76, ratePct: 0.4, date: DATE });
    expect(bare).toMatchObject({ end: null, goal: null });
  });

  test('a planned end already behind gives no end forecast', () => {
    expect(weightForecast({ program: bulk, endDate: '2026-11-01', fromKg: 76, ratePct: 0.4, date: DATE }).end).toBeNull();
  });
});

/** 21.4% body fat. */
const TAPE: Tape = { sex: 'male', heightCm: 175, waistCm: 91, neckCm: 38, hipCm: null };

describe('body fat ahead, from the waist', () => {
  const base = {
    programType: 'bulk' as const,
    goalBfPct: 23 as number | null,
    endDate: END,
    date: DATE,
    heightCm: 175,
    sex: 'male' as Tape['sex'],
    waist: { date: '2026-10-31', cm: 91 },
    neckCm: 38,
    hipCm: null as number | null,
    pace: { cmPerMonth: 0.6, days: 28 } as { cmPerMonth: number; days: number } | null,
  };

  test('the waist that gives a body fat is the inverse of the Navy formula', () => {
    const waist = navyWaistCm(23, TAPE);
    expect(navyBodyFatPct({ ...TAPE, waistCm: waist })).toBeCloseTo(23, 8);
    expect(waist).toBeGreaterThan(91);
  });

  test('now, at the planned end, and the day the limit is reached', () => {
    const f = fatForecast(base);
    const limitWaist = navyWaistCm(23, TAPE) ?? 0;
    expect(f?.pct).toBeCloseTo(21.4, 1);
    // 83 days after the measurement at 0.02 cm a day: 92.66 cm.
    expect(f?.endPct).toBeCloseTo(navyBodyFatPct({ ...TAPE, waistCm: 91 + 0.02 * 83 }) ?? 0, 8);
    const days = Math.round((limitWaist - 91) / 0.02);
    expect(f?.limit).toMatchObject({ pct: 23, waistCm: limitWaist, arrival: { kind: 'on', date: addDays('2026-10-31', days) } });
    expect(f?.rough).toBe(false);
  });

  test('a waist that is steady or shrinking never reaches a bulk limit; over it is reached', () => {
    expect(fatForecast({ ...base, pace: { cmPerMonth: 0, days: 28 } })?.limit?.arrival).toEqual({ kind: 'never' });
    expect(fatForecast({ ...base, pace: { cmPerMonth: -0.5, days: 28 } })?.limit?.arrival).toEqual({ kind: 'never' });
    expect(fatForecast({ ...base, goalBfPct: 20 })?.limit?.arrival).toEqual({ kind: 'reached' });
  });

  test('in a cut the body fat is a goal the waist shrinks toward', () => {
    const f = fatForecast({ ...base, programType: 'cut', goalBfPct: 15, pace: { cmPerMonth: -1.5, days: 28 } });
    expect(f?.limit?.arrival).toMatchObject({ kind: 'on' });
    expect(fatForecast({ ...base, programType: 'cut', goalBfPct: 15 })?.limit?.arrival).toEqual({ kind: 'never' });
  });

  test('without a waist pace: body fat now, no dates; under 4 weeks of pace it is a first guess', () => {
    const f = fatForecast({ ...base, pace: null });
    expect(f).toMatchObject({ waistCmPerMonth: null, endPct: null, limit: { arrival: null } });
    expect(fatForecast({ ...base, pace: { cmPerMonth: 0.6, days: 14 } })?.rough).toBe(true);
  });

  test('a limit date already behind an old measurement means about now', () => {
    const f = fatForecast({ ...base, waist: { date: '2026-08-01', cm: 91 }, pace: { cmPerMonth: 3, days: 28 }, goalBfPct: 22 });
    expect(f?.limit?.arrival).toMatchObject({ kind: 'on', date: DATE, weeks: 0 });
  });

  test('no limit set, or the formula cannot be used: nothing invented', () => {
    expect(fatForecast({ ...base, goalBfPct: null })?.limit).toBeNull();
    // A woman's needs the hip too.
    expect(fatForecast({ ...base, sex: 'female' })).toBeNull();
    expect(fatForecast({ ...base, sex: 'female', goalBfPct: 32, hipCm: 98 })?.limit?.arrival).toMatchObject({ kind: expect.any(String) });
  });
});

describe('what the program runs into first', () => {
  const weight = (ratePct: number | null, goalWeightKg: number | null = 80) =>
    weightForecast({ program: { ...bulk, goalWeightKg }, endDate: END, fromKg: 76, ratePct, date: DATE });
  const fat = (goalBfPct: number | null, cmPerMonth: number) =>
    fatForecast({
      programType: 'bulk',
      goalBfPct,
      endDate: END,
      date: DATE,
      heightCm: 175,
      sex: 'male',
      waist: { date: '2026-10-31', cm: 91 },
      neckCm: 38,
      hipCm: null,
      pace: { cmPerMonth, days: 28 },
    });

  test('the body-fat limit before the goal weight: with the weight on that day', () => {
    // A fast waist: 22% (92 cm) in about 2 weeks, long before 80 kg.
    const f = fat(22, 2);
    const stop = firstStop(weight(0.4), f, DATE);
    const on = f?.limit?.arrival?.kind === 'on' ? f.limit.arrival.date : '';
    expect(stop).toMatchObject({ what: 'fat', date: on });
    expect(stop?.weightKg).toBeGreaterThan(76);
    expect(stop?.weightKg).toBeLessThan(77.5);
  });

  test('the goal weight first; the planned end first; one already reached first of all', () => {
    expect(firstStop(weight(1), fat(23, 0.3), DATE)).toMatchObject({ what: 'goal', weightKg: 80 });
    expect(firstStop(weight(0.2), fat(23, 0.3), DATE)).toMatchObject({ what: 'end', date: END });
    expect(firstStop(weight(1), fat(20, 0.3), DATE)).toEqual({ what: 'fat', date: null, weightKg: 76 });
  });

  test('nothing set and no planned end: no stop', () => {
    const open = weightForecast({ program: { ...bulk, goalWeightKg: null }, endDate: null, fromKg: 76, ratePct: 0.4, date: DATE });
    expect(firstStop(open, null, DATE)).toBeNull();
  });
});
