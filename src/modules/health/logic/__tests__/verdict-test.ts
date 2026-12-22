import { verdictFor } from '../verdict';

describe('verdictFor', () => {
  const bulk = { type: 'bulk' as const, rateMinPct: 0.25, rateMaxPct: 0.5 };
  const cut = { type: 'cut' as const, rateMinPct: -1, rateMaxPct: -0.5 };
  const maintain = { type: 'maintain' as const, rateMinPct: -0.1, rateMaxPct: 0.1 };

  test('bulk', () => {
    expect(verdictFor(bulk, 0.1)).toBe('too_slow');
    expect(verdictFor(bulk, 0.25)).toBe('on_track');
    expect(verdictFor(bulk, 0.5)).toBe('on_track');
    expect(verdictFor(bulk, 0.9)).toBe('too_fast');
  });

  test('cut: losing more than the band is too fast', () => {
    expect(verdictFor(cut, -1.4)).toBe('too_fast');
    expect(verdictFor(cut, -0.7)).toBe('on_track');
    expect(verdictFor(cut, -0.2)).toBe('too_slow');
  });

  test('maintain', () => {
    expect(verdictFor(maintain, -0.3)).toBe('losing');
    expect(verdictFor(maintain, 0)).toBe('on_track');
    expect(verdictFor(maintain, 0.3)).toBe('gaining');
  });
});
