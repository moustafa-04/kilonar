import { goalProgress, programOn, programWeek, targetBand, targetKgPerWeek } from '../program';

describe('program', () => {
  const program = { startDate: '2026-10-03', rateMinPct: 0.25, rateMaxPct: 0.5 };

  test('programWeek counts from 1 on the start day', () => {
    expect(programWeek(program, '2026-10-02')).toBe(0);
    expect(programWeek(program, '2026-10-03')).toBe(1);
    expect(programWeek(program, '2026-10-09')).toBe(1);
    expect(programWeek(program, '2026-10-10')).toBe(2);
    expect(programWeek(program, '2026-10-24')).toBe(4);
  });

  test('targetKgPerWeek converts the %BW band to kg', () => {
    const { minKg, maxKg } = targetKgPerWeek(program, 80);
    expect(minKg).toBeCloseTo(0.2, 3);
    expect(maxKg).toBeCloseTo(0.4, 3);
  });

  test('a cut has negative rates', () => {
    const { minKg, maxKg } = targetKgPerWeek({ rateMinPct: -1, rateMaxPct: -0.5 }, 80);
    expect(minKg).toBeCloseTo(-0.8);
    expect(maxKg).toBeCloseTo(-0.4);
  });

  test('programOn picks the program running on a date', () => {
    const cut = { id: 1, startDate: '2026-01-01', endDate: '2026-09-30' };
    const bulk = { id: 2, startDate: '2026-10-03', endDate: null };
    expect(programOn([cut, bulk], '2025-12-31')).toBeNull();
    expect(programOn([cut, bulk], '2026-09-30')?.id).toBe(1);
    expect(programOn([cut, bulk], '2026-10-01')).toBeNull();
    expect(programOn([cut, bulk], '2026-10-24')?.id).toBe(2);
  });

  test('goalProgress counts the kilograms toward the goal, in either direction', () => {
    const cut = { startWeightKg: 92, goalWeightKg: 82 };
    expect(goalProgress(cut, 87.2)?.doneKg).toBeCloseTo(4.8);
    expect(goalProgress(cut, 87.2)?.totalKg).toBe(10);
    expect(goalProgress(cut, 93)?.doneKg).toBe(0);
    expect(goalProgress(cut, 80)?.doneKg).toBe(10);
    expect(goalProgress({ startWeightKg: 70, goalWeightKg: 75 }, 72)?.doneKg).toBeCloseTo(2);
    expect(goalProgress({ startWeightKg: 70, goalWeightKg: null }, 72)).toBeNull();
  });

  test('targetBand compounds the weekly % from the start weight', () => {
    const band = targetBand({ ...program, startWeightKg: 80 }, '2026-10-17');
    expect(band).toHaveLength(15);
    expect(band[0]).toEqual({ date: '2026-10-03', minKg: 80, maxKg: 80 });
    expect(band.at(-1)?.minKg).toBeCloseTo(80 * 1.0025 ** 2);
    expect(band.at(-1)?.maxKg).toBeCloseTo(80 * 1.005 ** 2);
  });
});
