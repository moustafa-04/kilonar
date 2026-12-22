import { addDays } from '@/core/dates';

import { dailyPerformance } from '../logic/performance';
import { buildSessions, type SetRow } from '../logic/strength';

function set(date: string, exercise: string, weightKg: number, title = 'ثلاثاء'): SetRow {
  return { workoutStart: `${date}T18:00`, date, title, exercise, setIndex: 0, setType: 'normal', weightKg, reps: 1 };
}

describe('dailyPerformance', () => {
  test("each main lift vs its own best on the same machine in the 4 weeks before", () => {
    const rows = [
      ...[100, 102, 104].map((w, i) => set(addDays('2026-10-01', i * 7), 'Lat Pulldown (Cable)', w)),
      set('2026-10-22', 'Lat Pulldown (Cable)', 99),
      // Other machine (Friday): its own reference, not compared with Tuesday's numbers.
      ...[80, 80].map((w, i) => set(addDays('2026-10-02', i * 7), 'Lat Pulldown (Cable)', w, 'جمعة')),
      set('2026-10-23', 'Lat Pulldown (Cable)', 84, 'جمعة'),
      // Isolation work doesn't count.
      ...[20, 20, 20].map((w, i) => set(addDays('2026-10-01', i * 7), 'Lateral Raise (Cable)', w)),
      set('2026-10-22', 'Lateral Raise (Cable)', 10),
    ];
    const signals = dailyPerformance(buildSessions(rows), '2026-10-20', '2026-10-24');

    expect(signals).toEqual([
      { date: '2026-10-22', index: 99 / 104, samples: 1 },
      { date: '2026-10-23', index: 84 / 80, samples: 1 },
    ]);
  });

  test('needs at least two earlier sessions as a reference', () => {
    const rows = [set('2026-10-15', 'Squat (Barbell)', 100), set('2026-10-22', 'Squat (Barbell)', 90)];
    expect(dailyPerformance(buildSessions(rows), '2026-10-20', '2026-10-24')).toEqual([]);
  });
});
