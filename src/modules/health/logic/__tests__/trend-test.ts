import { computeTrend, trendRate } from '../trend';

describe('computeTrend', () => {
  test('starts at the first weight and moves alpha of the way to each new weight', () => {
    const points = computeTrend(
      [
        { date: '2026-10-01', weightKg: 70 },
        { date: '2026-10-02', weightKg: 80 },
      ],
      0.1,
    );
    expect(points.map((p) => p.trendKg)).toEqual([70, 71]);
  });

  test('a missing day keeps the trend instead of counting as 0', () => {
    const points = computeTrend(
      [
        { date: '2026-10-01', weightKg: 70 },
        { date: '2026-10-03', weightKg: 80 },
      ],
      0.1,
    );
    expect(points).toEqual([
      { date: '2026-10-01', weightKg: 70, trendKg: 70 },
      { date: '2026-10-02', weightKg: null, trendKg: 70 },
      { date: '2026-10-03', weightKg: 80, trendKg: 71 },
    ]);
  });

  test('extends flat through `until` and sorts unsorted input', () => {
    const points = computeTrend(
      [
        { date: '2026-10-02', weightKg: 80 },
        { date: '2026-10-01', weightKg: 70 },
      ],
      0.5,
      '2026-10-04',
    );
    expect(points.map((p) => [p.date, p.trendKg])).toEqual([
      ['2026-10-01', 70],
      ['2026-10-02', 75],
      ['2026-10-03', 75],
      ['2026-10-04', 75],
    ]);
  });

  test('smooths noise: a one-day spike barely moves the trend', () => {
    const steady = Array.from({ length: 10 }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, weightKg: 75 }));
    const points = computeTrend([...steady, { date: '2026-10-11', weightKg: 77 }], 0.1);
    expect(points.at(-1)?.trendKg).toBeCloseTo(75.2);
  });

  test('no weigh-ins, no trend', () => {
    expect(computeTrend([], 0.1)).toEqual([]);
  });
});

describe('trendRate', () => {
  const linear = (days: number, perDay: number) =>
    Array.from({ length: days }, (_, i) => ({ date: `d${i}`, weightKg: null, trendKg: 75 + i * perDay }));

  test('measures the trend over the last 14 days, in kg and %BW per week', () => {
    const rate = trendRate(linear(30, 0.05));
    expect(rate?.windowDays).toBe(14);
    expect(rate?.kgPerWeek).toBeCloseTo(0.35);
    expect(rate?.pctPerWeek).toBeCloseTo((0.35 / (75 + 29 * 0.05)) * 100);
  });

  test('uses the history it has when shorter than 14 days', () => {
    expect(trendRate(linear(10, 0.05))?.windowDays).toBe(9);
  });

  test('needs at least a week of trend', () => {
    expect(trendRate(linear(7, 0.05))).toBeNull();
    expect(trendRate(linear(8, 0.05))?.windowDays).toBe(7);
  });
});
