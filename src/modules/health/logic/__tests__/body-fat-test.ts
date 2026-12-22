import { navyBodyFatPct, navyWaistCm, type Tape } from '../body-fat';

const man: Tape = { sex: 'male', heightCm: 178, waistCm: 85, neckCm: 37, hipCm: null };
const woman: Tape = { sex: 'female', heightCm: 165, waistCm: 75, neckCm: 32, hipCm: 98 };

describe('navyBodyFatPct (US Navy, cm)', () => {
  test('men: waist, neck and height, as in the published formula', () => {
    // A standard calculator example, ~17.2%.
    expect(navyBodyFatPct(man)).toBeCloseTo(17.2, 1);
    const expected = 495 / (1.0324 - 0.19077 * Math.log10(48) + 0.15456 * Math.log10(178)) - 450;
    expect(navyBodyFatPct(man)).toBeCloseTo(expected, 10);
  });

  test('women: the hip counts too', () => {
    const expected = 495 / (1.29579 - 0.35004 * Math.log10(75 + 98 - 32) + 0.221 * Math.log10(165)) - 450;
    expect(navyBodyFatPct(woman)).toBeCloseTo(expected, 10);
    // 165 cm, neck 32, waist 75, hip 98: in the high twenties.
    expect(expected).toBeGreaterThan(26);
    expect(expected).toBeLessThan(31);
  });

  test('a bigger waist means more body fat', () => {
    for (const tape of [man, woman]) {
      const now = navyBodyFatPct(tape) ?? 0;
      expect(navyBodyFatPct({ ...tape, waistCm: (tape.waistCm ?? 0) + 4 })).toBeGreaterThan(now);
    }
  });

  test('null when a part is missing or the numbers are impossible', () => {
    expect(navyBodyFatPct({ ...man, neckCm: null })).toBeNull();
    expect(navyBodyFatPct({ ...man, waistCm: null })).toBeNull();
    expect(navyBodyFatPct({ ...man, waistCm: 38, neckCm: 40 })).toBeNull();
    expect(navyBodyFatPct({ ...woman, hipCm: null })).toBeNull();
    // A man's hip is never needed.
    expect(navyBodyFatPct({ ...man, hipCm: 100 })).toBe(navyBodyFatPct(man));
  });

  test('the waist at a body fat is the same formula read backwards', () => {
    for (const tape of [man, woman]) {
      const waistCm = navyWaistCm(24, tape);
      expect(navyBodyFatPct({ ...tape, waistCm })).toBeCloseTo(24, 8);
    }
    expect(navyWaistCm(24, { ...woman, hipCm: null })).toBeNull();
    expect(navyWaistCm(24, { ...man, neckCm: null })).toBeNull();
  });
});
