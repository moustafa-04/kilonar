import { weeklyAverages, weekVerdict, withWeeklyChange } from '../weekly';

describe('weeklyAverages', () => {
  test('skips missing days instead of counting them as 0', () => {
    const weeks = weeklyAverages(
      [
        { date: '2026-10-03', weightKg: 74 },
        { date: '2026-10-05', weightKg: 76 },
      ],
      6,
    );
    expect(weeks).toEqual([{ weekStart: '2026-10-03', averageKg: 75, days: 2 }]);
  });

  test('the week start day changes the grouping', () => {
    const weighIns = [
      { date: '2026-10-03', weightKg: 74 }, // Saturday
      { date: '2026-10-05', weightKg: 76 }, // Monday
    ];
    expect(weeklyAverages(weighIns, 1).map((w) => w.weekStart)).toEqual(['2026-09-28', '2026-10-05']);
  });

  test('returns weeks oldest first, whatever the input order', () => {
    const weeks = weeklyAverages(
      [
        { date: '2026-10-20', weightKg: 75 },
        { date: '2026-10-04', weightKg: 74 },
      ],
      6,
    );
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-10-03', '2026-10-17']);
  });

  test('no weigh-ins, no weeks', () => {
    expect(weeklyAverages([], 6)).toEqual([]);
  });
});

describe('withWeeklyChange', () => {
  test('change from the previous week in kg and %', () => {
    const weeks = withWeeklyChange([
      { weekStart: '2026-10-03', averageKg: 75, days: 7 },
      { weekStart: '2026-10-10', averageKg: 75.3, days: 7 },
    ]);
    expect(weeks[0]).toMatchObject({ deltaKg: null, deltaPct: null });
    expect(weeks[1]?.deltaKg).toBeCloseTo(0.3);
    expect(weeks[1]?.deltaPct).toBeCloseTo(0.4);
  });

  test('a week with no weigh-ins breaks the chain', () => {
    const weeks = withWeeklyChange([
      { weekStart: '2026-10-03', averageKg: 75, days: 7 },
      { weekStart: '2026-10-17', averageKg: 76, days: 7 },
    ]);
    expect(weeks[1]).toMatchObject({ deltaKg: null, deltaPct: null });
  });
});

describe('weekVerdict', () => {
  const cut = { type: 'cut' as const, startDate: '2026-10-03', rateMinPct: -0.75, rateMaxPct: -0.5 };
  const week = (weekStart: string, days = 7, daysBefore = 7) => ({ weekStart, averageKg: 80, days, daysBefore, deltaKg: -0.5, deltaPct: -0.6 });

  test('from the fourth week of the program on', () => {
    expect(weekVerdict(week('2026-10-17'), cut)).toBeNull();
    expect(weekVerdict(week('2026-10-24'), cut)).toBe('on_track');
    expect(weekVerdict(week('2026-10-24'), null)).toBeNull();
  });

  test('only with a few mornings on both sides', () => {
    expect(weekVerdict(week('2026-10-24', 2), cut)).toBeNull();
    expect(weekVerdict(week('2026-10-24', 7, 2), cut)).toBeNull();
    expect(weekVerdict(week('2026-10-24', 3, 3), cut)).toBe('on_track');
  });

  test('a week a little off the pace is water; one far off is not', () => {
    const at = (deltaPct: number) => weekVerdict({ ...week('2026-10-24'), deltaPct }, cut);
    expect([-1.1, -0.95, -0.3, 0.1].map(at)).toEqual(['too_fast', 'on_track', 'on_track', 'too_slow']);
  });
});
