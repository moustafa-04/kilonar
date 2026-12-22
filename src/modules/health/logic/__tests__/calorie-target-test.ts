import { calorieTarget, dailyKcalForRate } from '../calorie-target';

describe('calorie target', () => {
  const bulk = { rateMinPct: 0.25, rateMaxPct: 0.5 };

  test('dailyKcalForRate: % body weight per week → kcal per day', () => {
    // 0.375% of 76 kg = 0.285 kg/week × 7700 / 7 ≈ 313.5 kcal/day.
    expect(dailyKcalForRate(0.375, 76)).toBeCloseTo(313.5);
    expect(dailyKcalForRate(-0.75, 80)).toBeCloseTo(-660);
  });

  test('first week: TDEE + surplus for the middle of the band, rounded to 10', () => {
    const t = calorieTarget({ tdee: 2115, program: bulk, bodyWeightKg: 76, previousTarget: null, maxWeeklyChange: 150 });
    expect(t.rawKcal).toBeCloseTo(2428.5);
    expect(t).toMatchObject({ targetKcal: 2430, capped: false });
  });

  test('moves at most ±150 kcal from last week', () => {
    const up = calorieTarget({ tdee: 2115, program: bulk, bodyWeightKg: 76, previousTarget: 2200, maxWeeklyChange: 150 });
    expect(up).toMatchObject({ targetKcal: 2350, capped: true });

    const down = calorieTarget({ tdee: 2115, program: bulk, bodyWeightKg: 76, previousTarget: 2700, maxWeeklyChange: 150 });
    expect(down).toMatchObject({ targetKcal: 2550, capped: true });

    const within = calorieTarget({ tdee: 2115, program: bulk, bodyWeightKg: 76, previousTarget: 2500, maxWeeklyChange: 150 });
    expect(within).toMatchObject({ targetKcal: 2430, capped: false });
  });

  test('a move smaller than the deadband leaves the target alone', () => {
    const input = { tdee: 2115, program: bulk, bodyWeightKg: 76, maxWeeklyChange: 150, deadband: 50 };
    expect(calorieTarget({ ...input, previousTarget: 2450 })).toMatchObject({ targetKcal: 2450, steady: true, capped: false });
    expect(calorieTarget({ ...input, previousTarget: 2500 })).toMatchObject({ targetKcal: 2430, steady: false });
    // No previous target: nothing to hold on to.
    expect(calorieTarget({ ...input, previousTarget: null })).toMatchObject({ targetKcal: 2430, steady: false });
  });

  test('a cut gets a deficit', () => {
    const t = calorieTarget({
      tdee: 2600,
      program: { rateMinPct: -1, rateMaxPct: -0.5 },
      bodyWeightKg: 80,
      previousTarget: null,
      maxWeeklyChange: 150,
    });
    expect(t.targetKcal).toBe(1940);
  });
});
