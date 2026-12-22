import { carbRange, dayCarbTargetG, phaseOf, type PreGymInput, preGymBriefing } from '../pre-gym';

/** 76 kg on 2,700 kcal: 2,700 − 608 (protein) − 675 (fat) = 1,417 kcal of carbs, 354 g; 45% by the workout is 159 g. */
const BODY = { weightKg: 76, heightCm: 175 };
const DAY_CARBS = dayCarbTargetG(2700, BODY);
const base: PreGymInput = {
  carbsG: 170,
  sodiumMg: 1800,
  usualSodiumMg: 3200,
  steps: 7000,
  dayCarbsG: DAY_CARBS,
  focus: 'push',
  minutesToStart: 90,
};

describe("the day's carbs", () => {
  test('what the calories leave after protein and fat, up to 6 g per kg', () => {
    expect(DAY_CARBS).toBeCloseTo(354.25);
    // In a cut they leave less: 1,800 − 608 − 450.
    expect(dayCarbTargetG(1800, BODY)).toBeCloseTo(185.5);
    expect(dayCarbTargetG(4000, BODY)).toBe(456);
    expect(dayCarbTargetG(null, BODY)).toBe(304);
  });
});

describe('ready to train?', () => {
  test('fuel and salt in, a normal day of walking: ready', () => {
    const b = preGymBriefing(base);
    expect(b.badge).toBe('go');
    expect(b.carbs).toMatchObject({ level: 'good', targetG: expect.closeTo(159.4, 1) });
    expect(b.sodium).toMatchObject({ level: 'good', targetMg: 1600 });
  });

  test('legs or a full-body day want half of the day’s carbs', () => {
    expect(preGymBriefing({ ...base, focus: 'legs' }).carbs).toMatchObject({ level: 'low', targetG: expect.closeTo(177.1, 1) });
  });

  test('a lot of walking needs a quick charge even when fed: 5 g per 1,000 steps over 10,000', () => {
    const b = preGymBriefing({ ...base, steps: 13_200 });
    expect(b.badge).toBe('charge');
    expect(b.steps).toEqual({ level: 'low', steps: 13_200, extraCarbsG: 16 });
    expect(b.addCarbsG).toBe(16);
  });

  test('carbs short: yellow from 60%, red under; what to add counts the steps too', () => {
    const short = preGymBriefing({ ...base, carbsG: 110, steps: 12_000 });
    expect(short).toMatchObject({ badge: 'charge', carbs: { level: 'low' } });
    expect(short.addCarbsG).toBeCloseTo(159.4 - 110 + 10, 1);
    expect(preGymBriefing({ ...base, carbsG: 60 }).carbs.level).toBe('veryLow');
  });

  test('sodium: green from half the usual day, red under 30% of it', () => {
    expect(preGymBriefing({ ...base, sodiumMg: 1200 }).sodium.level).toBe('low');
    expect(preGymBriefing({ ...base, sodiumMg: 900 }).sodium).toMatchObject({ level: 'veryLow', missingMg: 700 });
  });

  test('carbs and sodium both very low: red', () => {
    expect(preGymBriefing({ ...base, carbsG: 40, sodiumMg: 500 }).badge).toBe('empty');
  });

  test('nothing in yet: zero eaten; no usual sodium yet: 3,000 mg a day assumed', () => {
    const b = preGymBriefing({ ...base, carbsG: null, sodiumMg: null, usualSodiumMg: null, steps: null });
    expect(b).toMatchObject({ badge: 'empty', carbs: { eatenG: 0 }, sodium: { targetMg: 1500, usualKnown: false }, steps: { level: 'good', steps: null } });
  });

  test('no body weight: carbs are not judged', () => {
    expect(preGymBriefing({ ...base, carbsG: 0, dayCarbsG: null }).carbs).toMatchObject({ level: 'good', targetG: null, missingG: 0 });
  });
});

describe('when it judges', () => {
  test('from 3 hours before the usual start to 2 hours after it', () => {
    expect([phaseOf(181), phaseOf(180), phaseOf(0), phaseOf(-120), phaseOf(-121), phaseOf(null)]).toEqual([
      'early',
      'window',
      'window',
      'window',
      'after',
      'window',
    ]);
  });

  test('what to add, as a 10 g range', () => {
    expect(carbRange(43)).toEqual([40, 50]);
    expect(carbRange(6)).toEqual([10, 20]);
  });
});
