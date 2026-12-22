import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { WorkoutWindow } from '@/core/modules/types';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { computeCheckIn } from '../checkin';
import { loadDynamicTdee } from '../dynamic-tdee';
import { type HealthSource, syncWorkoutHeartRate } from '../healthconnect/sync';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

/** Gym workouts on Mon/Tue/Thu/Fri evenings in October 2026, as the gym module would report them. */
const WORKOUTS: WorkoutWindow[] = [5, 6, 8, 9, 12, 13, 15, 16, 19, 20, 22, 23].map((day) => ({
  start: at(day, 18, 30),
  end: at(day, 19, 45),
  date: `2026-10-${String(day).padStart(2, '0')}`,
}));

function source(bpms: number[], granted = true): HealthSource {
  return {
    granted: new Set(granted ? ['heartRate'] : []),
    nutritionByDay: async () => [],
    stepsByDay: async () => [],
    restingHrByDay: async () => [],
    sleepSessions: async () => [],
    heartRateBpms: jest.fn(async () => bpms),
  };
}

describe('dynamic TDEE', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
    setActiveModules([{ id: 'gym', title: 'gym', migrations: [], workoutWindows: async () => WORKOUTS }]);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test('workout heart rate is fetched once per finished workout, and retried while recent and empty', async () => {
    const now = new Date(at(24, 9));
    const s = source([110, 120, 130, 0, 250]);
    expect(await syncWorkoutHeartRate(db, s, '2026-10-24', now)).toBe(12);
    expect(await syncWorkoutHeartRate(db, s, '2026-10-24', now)).toBe(0);
    expect(s.heartRateBpms).toHaveBeenCalledTimes(12);
    const row = await db.first<{ avg_hr: number; samples: number }>("SELECT avg_hr, samples FROM workout_hr WHERE date = '2026-10-23'");
    expect(row).toEqual({ avg_hr: 120, samples: 3 }); // glitches (0, 250) dropped

    const empty = createTestDb();
    await runMigrations(empty, [{ id: 'health', migrations: healthMigrations }]);
    const silent = source([]);
    await syncWorkoutHeartRate(empty, silent, '2026-10-24', now);
    await syncWorkoutHeartRate(empty, silent, '2026-10-24', now);
    // Only workouts from the last 3 days (10-22, 10-23) are retried when the band had no data.
    expect(silent.heartRateBpms).toHaveBeenCalledTimes(12 + 2);
    empty.close();
  });

  test('no heart-rate permission: nothing is read', async () => {
    const s = source([120], false);
    expect(await syncWorkoutHeartRate(db, s, '2026-10-24')).toBe(0);
    expect(s.heartRateBpms).not.toHaveBeenCalled();
  });

  async function addSteps() {
    for (let i = 0; i <= 20; i++) {
      await db.run('INSERT INTO activity_day (date, steps, synced_at) VALUES (?, ?, ?)', [
        addDays('2026-10-03', i),
        i % 2 === 0 ? 9000 : 6000,
        'x',
      ]);
    }
    await syncWorkoutHeartRate(db, source([115, 125]), '2026-10-24', new Date(at(24, 9)));
  }

  test('in the first two weeks of a program the scale is not trusted: plan from the formulas', async () => {
    await addSteps();
    // The bulk started 2026-10-03; from 10-17 there are only 6 logged days by 10-23.
    const d = await loadDynamicTdee(db, '2026-10-24');
    expect(d.adaptive?.startDate).toBe('2026-10-17');
    expect(d.factor).toBeNull();
    expect(d.avg7).toBeNull();
    expect(d.modelAvg7).toBeGreaterThan(2000);
    const c = await computeCheckIn(db, '2026-10-24');
    expect(c.tdee).toBeCloseTo(d.modelAvg7 ?? 0);
  });

  describe('the countdown to the first calibration', () => {
    /** Food, weight and steps logged every day through the day before `date`, on top of the sample. */
    async function logThrough(date: string, skip: readonly string[] = []) {
      await addSteps();
      for (let d = '2026-10-03'; d < date; d = addDays(d, 1)) {
        if (skip.includes(d)) await db.run('UPDATE daily_log SET kcal = NULL WHERE date = ?', [d]);
        else await saveManualNutrition(db, d, { kcal: 2400, proteinG: null, carbsG: null, fatG: null });
        if (d > '2026-10-23') {
          await saveWeight(db, d, 75.5);
          await db.run('INSERT INTO activity_day (date, steps, synced_at) VALUES (?, ?, ?)', [d, 8000, 'x']);
        }
      }
    }

    test('it names the day, counted from the program start and the trend lag', async () => {
      // Started 10-03; settled from 10-17; 14 food days end 10-30, and 9 more make 11-08: the next check-in is Saturday 11-14.
      await logThrough('2026-11-01');
      const d = await loadDynamicTdee(db, '2026-11-01');
      expect(d.factor).toBeNull();
      expect(d.countdown).toEqual({ kind: 'on', date: '2026-11-14', daysLeft: 13, collected: 15, countsFrom: null });
    });

    test('it counts down, and the first calibration comes on the day it named', async () => {
      await logThrough('2026-11-14');
      const before = await loadDynamicTdee(db, '2026-11-13');
      expect(before.countdown).toMatchObject({ kind: 'on', date: '2026-11-14', daysLeft: 1 });
      const on = await loadDynamicTdee(db, '2026-11-14');
      expect(on.factor).not.toBeNull();
      expect(on.countdown).toBeNull();
    });

    test('in the first two weeks it says from which day they count', async () => {
      await addSteps();
      const d = await loadDynamicTdee(db, '2026-10-12');
      expect(d.countdown).toMatchObject({ kind: 'on', collected: 0, countsFrom: '2026-10-17' });
    });

    test('early on it says how many of the 14 days are in', async () => {
      await addSteps();
      const d = await loadDynamicTdee(db, '2026-10-24');
      expect(d.countdown).toMatchObject({ kind: 'on', date: '2026-11-14', daysLeft: 21 });
      // 10-17 to 10-22: the sample has no calories for 10-23.
      expect(d.countdown).toMatchObject({ collected: 6 });
    });

    test('days missed push it back', async () => {
      const gap: string[] = [];
      for (let i = 0; i < 12; i++) gap.push(addDays('2026-10-17', i));
      await logThrough('2026-11-08', gap);
      const d = await loadDynamicTdee(db, '2026-11-08');
      expect(d.countdown).toMatchObject({ kind: 'on' });
      const countdown = d.countdown?.kind === 'on' ? d.countdown.date : '';
      expect(countdown > '2026-11-14').toBe(true);
    });

    test('a stream that stopped is named instead of a date that would never come', async () => {
      await logThrough('2026-11-01');
      await db.run("DELETE FROM activity_day WHERE date >= '2026-10-20'");
      expect((await loadDynamicTdee(db, '2026-11-01')).countdown).toEqual({ kind: 'stopped', stream: 'steps' });
    });

    test('no weigh-ins or food for a week: the same', async () => {
      await addSteps();
      await db.run("INSERT INTO activity_day (date, steps, synced_at) VALUES ('2026-11-10', 8000, 'x')");
      const d = await loadDynamicTdee(db, '2026-11-11');
      expect(d.countdown).toMatchObject({ kind: 'stopped' });
    });
  });

  /** Two more months before the sample: gaining slowly on 2700 kcal, under a program started long ago. */
  async function addHistory(steps: boolean) {
    await db.run("UPDATE programs SET start_date = '2026-08-01'");
    for (let i = 0; i < 63; i++) {
      const date = addDays('2026-08-01', i);
      await saveWeight(db, date, 73 + i * 0.02);
      await saveManualNutrition(db, date, { kcal: 2700, proteinG: null, carbsG: null, fatG: null });
      if (steps) await db.run('INSERT INTO activity_day (date, steps, synced_at) VALUES (?, ?, ?)', [date, 8000, 'x']);
    }
    for (let i = 0; i < 21; i++) {
      const date = addDays('2026-10-03', i);
      await saveManualNutrition(db, date, { kcal: 2700, proteinG: null, carbsG: null, fatG: null });
    }
  }

  test('with steps, workouts and calories the model learns gradually from the scale', async () => {
    await addHistory(true);
    await addSteps();

    const d = await loadDynamicTdee(db, '2026-10-24');
    expect(d.age).toBe(30);
    expect(d.days.at(-1)?.date).toBe('2026-10-23');
    expect(d.days).toHaveLength(28);
    const gymDay = d.days.find((x) => x.date === '2026-10-22');
    const restDay = d.days.find((x) => x.date === '2026-10-21');
    expect(gymDay).toMatchObject({ workouts: 1, workoutsWithHr: 1 });
    expect(gymDay?.exercise).toBeGreaterThan(300);
    expect(restDay?.exercise).toBe(0);

    expect(d.adaptive?.tdee).not.toBeNull();
    expect(d.factor).not.toBeNull();
    // This week's step moved toward what the scale showed, without reaching it.
    const step = d.step;
    expect(step).not.toBeNull();
    expect(d.factor).toBe(step?.factor);
    expect(Math.abs((step?.observed ?? 0) - (step?.factor ?? 0))).toBeLessThanOrEqual(Math.abs((step?.observed ?? 0) - (step?.previous ?? 0)));
    const last7 = d.days.map((x) => x.tdee).filter((x): x is number => x !== null).slice(-7);
    expect(d.avg7).toBeCloseTo(last7.reduce((s, v) => s + v, 0) / 7);

    // The weekly check-in now plans from that 7-day average, and says how far to trust it.
    const c = await computeCheckIn(db, '2026-10-24');
    expect(c.tdee).toBeCloseTo(d.avg7 ?? 0);
    expect(c.tdeeSource).toBe('calibrated');
    expect(c.notes.some((n) => n.kind === 'calibration')).toBe(true);
    expect(c.notes.find((n) => n.kind === 'confidence')).toMatchObject({ level: expect.stringMatching(/high|medium/) });
  });

  test('the factor stays the same through the week, like the plan built on it', async () => {
    await addHistory(true);
    await addSteps();
    const saturday = await loadDynamicTdee(db, '2026-10-24');
    await saveWeight(db, '2026-10-24', 78);
    const tuesday = await loadDynamicTdee(db, '2026-10-27');
    expect(tuesday.factor).toBe(saturday.factor);
  });

  test('days after the last import follow the usual schedule until the real workouts come in', async () => {
    await addHistory(true);
    await addSteps();
    const imported = WORKOUTS.filter((w) => w.date <= '2026-10-20');
    setActiveModules([
      { id: 'gym', title: 'gym', migrations: [], workoutWindows: async () => imported, workoutsKnownThrough: async () => '2026-10-20' },
    ]);
    const d = await loadDynamicTdee(db, '2026-10-24');
    const day = (date: string) => d.days.find((x) => x.date === date);
    // Wednesday is not a training day; Thursday and Friday get a usual session (75 min at 120 bpm).
    expect(day('2026-10-21')).toMatchObject({ exerciseSource: 'usual', workouts: 0, exercise: 0 });
    expect(day('2026-10-22')).toMatchObject({ exerciseSource: 'usual', workouts: 1 });
    expect(Math.abs((day('2026-10-22')?.exercise ?? 0) - (day('2026-10-15')?.exercise ?? 0))).toBeLessThan(15);
    expect(day('2026-10-20')).toMatchObject({ exerciseSource: 'logged', workouts: 1 });

    // Once imported, the real sessions replace the estimate.
    setActiveModules([
      { id: 'gym', title: 'gym', migrations: [], workoutWindows: async () => WORKOUTS, workoutsKnownThrough: async () => '2026-10-23' },
    ]);
    const after = await loadDynamicTdee(db, '2026-10-24');
    expect(after.days.find((x) => x.date === '2026-10-22')).toMatchObject({ exerciseSource: 'logged', workouts: 1, workoutsWithHr: 1 });
  });

  test('more than two weeks without an import: those days count as rest', async () => {
    await addHistory(true);
    await addSteps();
    // Mondays in September, imported up to Sunday 4 October.
    const mondays = [7, 14, 21, 28].map((day) => ({
      start: new Date(2026, 8, day, 18, 30).toISOString(),
      end: new Date(2026, 8, day, 19, 45).toISOString(),
      date: `2026-09-${String(day).padStart(2, '0')}`,
    }));
    setActiveModules([
      { id: 'gym', title: 'gym', migrations: [], workoutWindows: async () => mondays, workoutsKnownThrough: async () => '2026-10-04' },
    ]);
    const d = await loadDynamicTdee(db, '2026-10-24');
    expect(d.days.find((x) => x.date === '2026-10-12')).toMatchObject({ exerciseSource: 'usual', workouts: 1 });
    expect(d.days.find((x) => x.date === '2026-10-19')).toMatchObject({ exerciseSource: 'logged', workouts: 0 });
  });

  test('without step data it falls back to the scale-based estimate', async () => {
    await addHistory(false);
    const d = await loadDynamicTdee(db, '2026-10-24');
    expect(d.factor).toBeNull();
    expect(d.avg7).toBeNull();
    const c = await computeCheckIn(db, '2026-10-24');
    expect(c.tdeeSource).toBe('scale');
    expect(d.adaptive?.tdee).toBeGreaterThan((d.bmr ?? 0) * 1.2);
    expect(c.tdee).toBeCloseTo(d.adaptive?.tdee ?? 0);
  });

  test('without steps or a usable scale estimate: BMR × 1.4', async () => {
    const d = await loadDynamicTdee(db, '2026-10-24');
    expect(d.modelAvg7).toBeNull();
    const c = await computeCheckIn(db, '2026-10-24');
    expect(c.tdee).toBeCloseTo((d.bmr ?? 0) * 1.4);
  });
});
