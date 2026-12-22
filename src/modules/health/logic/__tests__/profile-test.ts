import { activityFactor, ageIn, isValidBirthYear, isValidHeight } from '../profile';

test('heights the formulas can use', () => {
  expect([null, 119, 120, 175.5, 230, 231, Number.NaN].map(isValidHeight)).toEqual([false, false, true, true, true, false, false]);
});

test('birth years: from 13 to 100 years old', () => {
  expect(ageIn(2026, 1996)).toBe(30);
  expect([null, 2014, 2013, 1996, 1926, 1925, 1996.5].map((y) => isValidBirthYear(y, 2026))).toEqual([false, false, true, true, true, false, false]);
});

test("the first guess at the day's burn grows with the day and with the training", () => {
  expect(activityFactor('sitting', 0)).toBe(1.25);
  expect(activityFactor('sitting', 3)).toBeCloseTo(1.355);
  expect(activityFactor('light', 4)).toBeCloseTo(1.54);
  expect(activityFactor('active', 7)).toBeCloseTo(1.845);
  // Never past a week of training days.
  expect(activityFactor('light', 12)).toBe(activityFactor('light', 7));
  expect(activityFactor('light', -2)).toBe(1.4);
});
