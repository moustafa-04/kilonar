import { addDays } from '@/core/dates';

import type { FatForecast } from '../forecast';
import { nextPhase } from '../next-phase';

const DATE = '2026-11-23';
const fat = { pct: 22.4 } as FatForecast;

describe('the phase after this one', () => {
  test('a bulk at its body-fat limit: a 6-week mini-cut to 3 points under, about 540 kcal a day under maintenance', () => {
    const p = nextPhase({ program: { type: 'bulk', goalBfPct: 22 }, stop: { what: 'fat', date: null, weightKg: 78 }, fat, weightKg: 78.04, date: DATE });
    expect(p?.kind).toBe('miniCut');
    expect(p?.program).toMatchObject({ type: 'cut', rateMinPct: -0.75, rateMaxPct: -0.5, plannedWeeks: 6, goalBfPct: 19.4, startDate: DATE, startWeightKg: 78 });
    expect(p?.kcalPerDay).toBe(-540);
  });

  test('a bulk at its goal weight or planned end, or a finished cut: 4 weeks at maintenance first', () => {
    const goal = nextPhase({ program: { type: 'bulk', goalBfPct: 22 }, stop: { what: 'goal', date: addDays(DATE, 10), weightKg: 80 }, fat, weightKg: 79, date: DATE });
    expect(goal).toMatchObject({ kind: 'maintain', kcalPerDay: 0, program: { type: 'maintain', plannedWeeks: 4 } });
    const cut = nextPhase({ program: { type: 'cut', goalBfPct: 15 }, stop: { what: 'fat', date: null, weightKg: 72 }, fat, weightKg: 72, date: DATE });
    expect(cut?.kind).toBe('maintain');
  });

  test('maintenance done: a lean bulk of 16 weeks', () => {
    const p = nextPhase({ program: { type: 'maintain', goalBfPct: null }, stop: { what: 'end', date: addDays(DATE, 3), weightKg: 76 }, fat: null, weightKg: 76, date: DATE });
    expect(p).toMatchObject({ kind: 'leanBulk', program: { type: 'bulk', rateMinPct: 0.25, rateMaxPct: 0.5, plannedWeeks: 16 } });
  });

  test('more than 3 weeks away, or nothing ahead: no plan yet', () => {
    expect(nextPhase({ program: { type: 'bulk', goalBfPct: 22 }, stop: { what: 'fat', date: addDays(DATE, 30), weightKg: 79 }, fat, weightKg: 77, date: DATE })).toBeNull();
    expect(nextPhase({ program: { type: 'bulk', goalBfPct: null }, stop: null, fat: null, weightKg: 77, date: DATE })).toBeNull();
  });
});
