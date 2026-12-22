import { hydration, litres } from '../hydration';

const day = { weightKg: 76, steps: 9000, workoutMin: 75, workoutEstimated: false, creatine: true, sodiumMg: 2800 };

describe("the day's water", () => {
  test('35 ml per kg, 60 ml per 1,000 steps over 5,000, 500 ml an hour of lifting, 600 ml with creatine', () => {
    const h = hydration(day);
    expect(h).toMatchObject({ baseMl: 2660, stepsMl: 240, workoutMl: 625, creatineMl: 600, highSodium: false });
    expect(h.totalMl).toBe(4125);
    expect(litres(h.totalMl)).toBe(4.1);
  });

  test('a rest day without creatine and few steps: the base alone', () => {
    const h = hydration({ ...day, steps: 4000, workoutMin: null, creatine: false });
    expect(h.totalMl).toBe(2660);
    expect(h.workoutEstimated).toBe(false);
  });

  test('no steps in yet count as none; the usual session is marked as an estimate', () => {
    const h = hydration({ ...day, steps: null, workoutEstimated: true });
    expect(h).toMatchObject({ stepsMl: 0, workoutEstimated: true });
  });

  test('over 3,500 mg of sodium: a word about salt and water', () => {
    expect(hydration({ ...day, sodiumMg: 3600 }).highSodium).toBe(true);
    expect(hydration({ ...day, sodiumMg: null }).highSodium).toBe(false);
  });
});
