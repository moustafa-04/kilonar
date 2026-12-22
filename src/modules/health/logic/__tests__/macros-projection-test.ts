import { macroTargets, rangeStatus, referenceWeightKg, SLEEP_TARGET_HOURS } from '../macros';
import { bandFromInput, inputFromBand, projectWeight, weeksToReach } from '../projection';

describe('macros', () => {
  test('training: protein 1.6–2.2 g/kg, fat 20–35% of the calories, carbs the rest', () => {
    const { proteinG, fatG, carbsG } = macroTargets({ weightKg: 75, heightCm: 175, trains: true }, 2700);
    expect(proteinG).toEqual({ min: 120, max: 165 });
    expect(fatG.min).toBeCloseTo(60);
    expect(fatG.max).toBeCloseTo(105);
    // 2,700 − 660 − 945 and 2,700 − 480 − 540, over 4.
    expect(carbsG.min).toBeCloseTo(273.75);
    expect(carbsG.max).toBeCloseTo(420);
  });

  test('without training, less protein is enough', () => {
    expect(macroTargets({ weightKg: 60, heightCm: 165, trains: false }, 1600).proteinG).toEqual({ min: 72, max: 96 });
  });

  test('a high body weight is not all counted: protein stays something one can eat', () => {
    // 27 × 1.75² = 82.7 kg, and a quarter of the 47.3 kg above it.
    expect(referenceWeightKg({ weightKg: 130, heightCm: 175 })).toBeCloseTo(94.5, 1);
    expect(referenceWeightKg({ weightKg: 80, heightCm: 175 })).toBe(80);
    const { proteinG, carbsG } = macroTargets({ weightKg: 130, heightCm: 175, trains: true }, 2000);
    expect(proteinG.max * 4).toBeLessThan(2000 * 0.45);
    expect(carbsG.min).toBeGreaterThan(100);
  });

  test('the three always fit the target, even a small one', () => {
    for (const kcal of [1200, 1500, 2200, 3500]) {
      const { proteinG, fatG, carbsG } = macroTargets({ weightKg: 95, heightCm: 160, trains: true }, kcal);
      expect(carbsG.min).toBeGreaterThanOrEqual(0);
      expect(carbsG.max).toBeGreaterThan(carbsG.min);
      expect(proteinG.min * 4 + fatG.min * 9 + carbsG.max * 4).toBeCloseTo(kcal);
    }
  });

  test('rangeStatus and the sleep target', () => {
    expect(rangeStatus(7, SLEEP_TARGET_HOURS)).toBe('below');
    expect(rangeStatus(8, SLEEP_TARGET_HOURS)).toBe('within');
    expect(rangeStatus(9.5, SLEEP_TARGET_HOURS)).toBe('above');
  });
});

describe('projection', () => {
  test('projectWeight compounds weekly', () => {
    expect(projectWeight(75, 0.5, 2)).toBeCloseTo(75 * 1.005 ** 2);
    expect(projectWeight(75, 0.5, 0)).toBe(75);
  });

  test('weeksToReach', () => {
    expect(weeksToReach(75, 80, 0.375)).toBeCloseTo(Math.log(80 / 75) / Math.log(1.00375));
    expect(weeksToReach(75, 70, 0.375)).toBeNull();
    expect(weeksToReach(75, 75, 0.375)).toBe(0);
    expect(weeksToReach(75, 80, 0)).toBeNull();
  });

  test('the program form uses positive magnitudes; stored rates are signed', () => {
    expect(bandFromInput('bulk', 0.5, 0.25)).toEqual({ rateMinPct: 0.25, rateMaxPct: 0.5 });
    expect(bandFromInput('cut', 0.5, 1)).toEqual({ rateMinPct: -1, rateMaxPct: -0.5 });
    expect(bandFromInput('maintain', 0, 0.1)).toEqual({ rateMinPct: -0.1, rateMaxPct: 0.1 });

    expect(inputFromBand('cut', -1, -0.5)).toEqual({ low: 0.5, high: 1 });
    expect(inputFromBand('bulk', 0.25, 0.5)).toEqual({ low: 0.25, high: 0.5 });
    expect(inputFromBand('maintain', -0.1, 0.1)).toEqual({ low: 0, high: 0.1 });
  });
});
