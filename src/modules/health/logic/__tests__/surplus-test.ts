import { dailyKcalForRate } from '../calorie-target';
import { type SurplusInput, smartSurplus } from '../surplus';

/** A lean bulk: 0.25–0.5 %/week at ~76 kg, past the first weeks, TDEE from formulas. */
const leanBulk: SurplusInput = {
  programType: 'bulk',
  rateMinPct: 0.25,
  rateMaxPct: 0.5,
  bodyWeightKg: 76,
  ratePctPerWeek: 0.375,
  programDays: 35,
  tdeeSource: 'model',
  waistCmPerMonth: 0.2,
  waistMaxCmPerMonth: 0.5,
};
const base = dailyKcalForRate(0.375, 76);

describe('smart surplus', () => {
  test('a lean bulk starts around +300 kcal: the middle of the band', () => {
    expect(base).toBeGreaterThan(290);
    expect(base).toBeLessThan(330);
    const s = smartSurplus(leanBulk);
    expect(s.surplusKcal).toBeCloseTo(base);
    expect(s.notes.map((n) => n.kind)).toEqual(['base', 'rateOk']);
  });

  test('gaining too slowly on formula TDEE: half the gap is added, at most 150', () => {
    const s = smartSurplus({ ...leanBulk, ratePctPerWeek: 0.1 });
    const expected = base + dailyKcalForRate(0.375 - 0.1, 76) / 2;
    expect(s.surplusKcal).toBeCloseTo(expected);
    expect(s.notes.at(-1)).toMatchObject({ kind: 'rate', actualPct: 0.1 });

    const stalled = smartSurplus({ ...leanBulk, ratePctPerWeek: -0.5 });
    expect(stalled.surplusKcal).toBeCloseTo(base + 150);
  });

  test('a reading just outside the band is within the noise: nothing is corrected, and it says which side', () => {
    for (const [ratePctPerWeek, outside] of [
      [0.16, 'below'],
      [0.59, 'above'],
    ] as const) {
      const s = smartSurplus({ ...leanBulk, ratePctPerWeek });
      expect(s.surplusKcal).toBeCloseTo(base);
      expect(s.notes.at(-1)).toEqual({ kind: 'rateOk', actualPct: ratePctPerWeek, outside });
    }
    expect(smartSurplus(leanBulk).notes.at(-1)).toEqual({ kind: 'rateOk', actualPct: 0.375 });
  });

  test('gaining too fast: the surplus shrinks', () => {
    const s = smartSurplus({ ...leanBulk, ratePctPerWeek: 0.7 });
    expect(s.surplusKcal).toBeLessThan(base);
  });

  test('a measured TDEE already holds the rate: no second correction', () => {
    const s = smartSurplus({ ...leanBulk, ratePctPerWeek: 0.15, tdeeSource: 'calibrated' });
    expect(s.surplusKcal).toBeCloseTo(base);
    expect(s.notes.map((n) => n.kind)).toEqual(['base', 'measured']);
  });

  test('first three weeks: water weight, nothing is corrected', () => {
    const s = smartSurplus({ ...leanBulk, programDays: 10, ratePctPerWeek: 1.2, waistCmPerMonth: 3 });
    expect(s.surplusKcal).toBeCloseTo(base);
    expect(s.notes[1]).toEqual({ kind: 'transition', daysLeft: 11 });
  });

  test('waist growing too fast halves the surplus', () => {
    const s = smartSurplus({ ...leanBulk, waistCmPerMonth: 1.2 });
    expect(s.surplusKcal).toBeCloseTo(base / 2);
    expect(s.notes.at(-1)).toMatchObject({ kind: 'waist', cmPerMonth: 1.2 });
  });

  test('too fast by one waist before the bathroom: nothing is cut, and it asks for another', () => {
    const s = smartSurplus({ ...leanBulk, waistCmPerMonth: 1.2, waistUnconfirmed: true });
    expect(s.surplusKcal).toBeCloseTo(base);
    expect(s.notes.at(-1)).toEqual({ kind: 'waistUnconfirmed', cmPerMonth: 1.2 });
  });

  test('a bulk surplus stays within 100–500', () => {
    const tiny = smartSurplus({ ...leanBulk, rateMinPct: 0.05, rateMaxPct: 0.1, waistCmPerMonth: 2 });
    expect(tiny.surplusKcal).toBe(100);
    expect(tiny.notes.at(-1)).toEqual({ kind: 'bounded', kcal: 100 });
  });

  test('a cut is a deficit; waist does not apply', () => {
    const s = smartSurplus({ ...leanBulk, programType: 'cut', rateMinPct: -0.75, rateMaxPct: -0.5, ratePctPerWeek: -0.6, waistCmPerMonth: 2 });
    expect(s.surplusKcal).toBeCloseTo(dailyKcalForRate(-0.625, 76));
    expect(s.notes.some((n) => n.kind === 'waist')).toBe(false);
  });
});
