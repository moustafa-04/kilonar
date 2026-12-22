import { type GoalBody, goalBlock, healthyRange, isBelowHealthy, unsafeProgram } from '../healthy-weight';

const YEAR = 2027;
const body = (patch: Partial<GoalBody> = {}): GoalBody => ({ heightCm: 178, birthYear: 1990, weightKg: 92, ...patch });

test('the healthy range for a height', () => {
  expect(healthyRange(178)).toEqual({ minKg: 59, maxKg: 79 });
  expect(healthyRange(160)).toEqual({ minKg: 48, maxKg: 64 });
  expect(isBelowHealthy(58.9, 178)).toBe(true);
  expect(isBelowHealthy(59, 178)).toBe(false);
});

test('losing and gaining are for adults; losing not for someone already thin', () => {
  expect(goalBlock('cut', body({ birthYear: 2010 }), YEAR)).toBe('young');
  expect(goalBlock('bulk', body({ birthYear: 2010 }), YEAR)).toBe('young');
  expect(goalBlock('maintain', body({ birthYear: 2010 }), YEAR)).toBeNull();
  expect(goalBlock('cut', body({ weightKg: 59.5 }), YEAR)).toBe('underweight');
  expect(goalBlock('bulk', body({ weightKg: 55 }), YEAR)).toBeNull();
  expect(goalBlock('cut', body(), YEAR)).toBeNull();
});

test('a program typed in by hand keeps to the same limits as the setup', () => {
  const cut = { type: 'cut' as const, rateMinPct: -0.75, goalWeightKg: 80 };
  expect(unsafeProgram(cut, body(), YEAR)).toBeNull();
  expect(unsafeProgram({ ...cut, rateMinPct: -1 }, body(), YEAR)).toBeNull();
  expect(unsafeProgram({ ...cut, rateMinPct: -1.2 }, body(), YEAR)).toBe('tooFast');
  expect(unsafeProgram({ ...cut, goalWeightKg: 55 }, body(), YEAR)).toBe('tooLow');
  expect(unsafeProgram({ ...cut, goalWeightKg: null }, body(), YEAR)).toBeNull();
  expect(unsafeProgram(cut, body({ birthYear: 2012 }), YEAR)).toBe('young');
  expect(unsafeProgram(cut, body({ weightKg: 58 }), YEAR)).toBe('underweight');
  // A phase planned ahead: the weight then isn't known.
  expect(unsafeProgram(cut, body({ weightKg: null }), YEAR)).toBeNull();
  expect(unsafeProgram({ type: 'bulk', rateMinPct: 0.5, goalWeightKg: 100 }, body(), YEAR)).toBeNull();
});
