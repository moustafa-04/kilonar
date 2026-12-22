import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import { createTestDb } from '@/test-utils/node-db';

import { ensureWeeklyCheckIn, recalculateCheckIn } from '../checkin';
import { loadDailyTarget } from '../daily-target-overview';
import { loadDynamicTdee } from '../dynamic-tdee';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';
import { startProgram } from '../repo/programs-repo';
import { type ActivityLevel, healthSettings, type Sex } from '../settings';
import { ACTIVITY_DAY } from '../tables';
import type { ProgramType } from '../types';

/** A Wednesday: the week before it started on a Saturday, so the first week is a short one. */
const DAY_ONE = '2026-11-11' as IsoDate;
const NEXT_WEEK = '2026-11-14' as IsoDate;

interface Person {
  sex: Sex;
  birthYear: number;
  heightCm: number;
  weightKg: number;
  activity?: ActivityLevel;
  trainingDays?: number;
  goal?: ProgramType;
  /** % of body weight per week. */
  rate?: [number, number];
}

describe('someone who opened the app today', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    setActiveModules([]);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  const setUp = async (p: Person) => {
    await healthSettings.save(db, 'sex', p.sex);
    await healthSettings.save(db, 'birthYear', p.birthYear);
    await healthSettings.save(db, 'heightCm', p.heightCm);
    await healthSettings.save(db, 'activityLevel', p.activity ?? 'light');
    await healthSettings.save(db, 'trainingDaysPerWeek', p.trainingDays ?? 0);
    await saveWeight(db, DAY_ONE, p.weightKg);
    const [rateMinPct, rateMaxPct] = p.rate ?? [-0.75, -0.5];
    await startProgram(db, {
      name: 'Plan',
      type: p.goal ?? 'cut',
      startDate: DAY_ONE,
      startWeightKg: p.weightKg,
      rateMinPct,
      rateMaxPct,
      plannedWeeks: 12,
      goalWeightKg: null,
      goalBfPct: null,
      notes: null,
    });
    return recalculateCheckIn(db, DAY_ONE);
  };
  const MAN: Person = { sex: 'male', birthYear: 1990, heightCm: 178, weightKg: 92, trainingDays: 3 };
  const steps = async (from: IsoDate, days: number, perDay: number) => {
    for (let i = 0; i < days; i++) {
      await db.run(`INSERT INTO ${ACTIVITY_DAY} (date, steps, synced_at) VALUES (?, ?, ?)`, [addDays(from, i), perDay, 'x']);
    }
  };

  test('one weigh-in is enough for a target, from the formulas', async () => {
    const c = await setUp(MAN);
    // Mifflin 920 + 1112.5 − 180 + 5 = 1857.5, times 1.4 + 3 × 0.035.
    expect(c?.tdeeSource).toBe('bmr');
    expect(c?.tdee).toBeCloseTo(1857.5 * 1.505, 0);
    // 0.625 % of 92 kg a week is 632 kcal a day.
    expect(c?.kcalTarget).toBe(2160);
    expect(c?.notes.map((n) => n.kind)).toEqual(['base', 'transition', 'first']);
    expect(c?.notes).toContainEqual({ kind: 'transition', daysLeft: 21 });
    // Today's number is there at once.
    expect((await loadDailyTarget(db, DAY_ONE)).balance).toMatchObject({ targetKcal: 2160, shiftKcal: 0 });
  });

  test("a month of the phone's own steps says more than a description of the day", async () => {
    await steps(addDays(DAY_ONE, -28), 28, 9000);
    const c = await setUp({ ...MAN, activity: 'sitting' });
    expect(c?.tdeeSource).toBe('model');
    const d = await loadDynamicTdee(db, DAY_ONE);
    expect(d.days.filter((day) => day.tdee !== null).length).toBeGreaterThanOrEqual(7);
    // The three training days of the settings are in it, spread over the week, and said to be.
    expect(d.days.at(-1)).toMatchObject({ exerciseSource: 'declared', workouts: 1 });
    expect(d.days.at(-1)?.exercise).toBeGreaterThan(50);
    expect(c?.tdee).toBeCloseTo(d.modelAvg7 ?? 0, 5);
    // Reasonable for this body: between sitting all day and working on one's feet.
    expect(c?.tdee).toBeGreaterThan(1857.5 * 1.3);
    expect(c?.tdee).toBeLessThan(1857.5 * 1.7);
  });

  test('two days of steps are not a usual week yet', async () => {
    await steps(addDays(DAY_ONE, -2), 2, 15_000);
    expect((await setUp(MAN))?.tdeeSource).toBe('bmr');
  });

  test('without training days, none is counted', async () => {
    await steps(addDays(DAY_ONE, -28), 28, 6000);
    await setUp({ ...MAN, trainingDays: 0 });
    expect((await loadDynamicTdee(db, DAY_ONE)).days.at(-1)).toMatchObject({ exercise: 0, workouts: 0, exerciseSource: 'logged' });
  });

  test('a small body in a cut stops at the least to eat without a doctor', async () => {
    const c = await setUp({ sex: 'female', birthYear: 1985, heightCm: 158, weightKg: 56, activity: 'sitting', rate: [-1, -0.75] });
    expect(c?.kcalTarget).toBe(1200);
    expect(c?.notes).toContainEqual({ kind: 'minimum', kcal: 1200 });
    // And a big day is not paid back below it.
    await saveManualNutrition(db, DAY_ONE, { kcal: 3000, proteinG: null, carbsG: null, fatG: null });
    expect((await loadDailyTarget(db, addDays(DAY_ONE, 1))).balance?.targetKcal).toBe(1200);
  });

  test('a heavy body: the deficit stops at 1,000 a day', async () => {
    const c = await setUp({ sex: 'male', birthYear: 1980, heightCm: 180, weightKg: 150, rate: [-1, -0.75] });
    expect(c?.surplusKcal).toBe(-1000);
    expect(c?.kcalTarget).toBeGreaterThan(2000);
  });

  test('gaining and holding work the same way', async () => {
    const gain = await setUp({ sex: 'female', birthYear: 2000, heightCm: 165, weightKg: 52, trainingDays: 4, goal: 'bulk', rate: [0.25, 0.5] });
    expect(gain?.surplusKcal).toBeGreaterThanOrEqual(100);
    expect(gain?.kcalTarget).toBeGreaterThan(gain?.tdee ?? 0);
    const keep = await setUp({ ...MAN, goal: 'maintain', rate: [-0.1, 0.1] });
    expect(Math.abs((keep?.kcalTarget ?? 0) - (keep?.tdee ?? 0))).toBeLessThan(10);
  });

  test('the next week keeps the target while nothing new is known, and moves gently once there is', async () => {
    const first = await setUp(MAN);
    await saveWeight(db, addDays(DAY_ONE, 1), 91.4);
    await saveManualNutrition(db, addDays(DAY_ONE, 1), { kcal: 2200, proteinG: null, carbsG: null, fatG: null });
    const second = await ensureWeeklyCheckIn(db, NEXT_WEEK);
    expect(second?.weekStart).toBe(NEXT_WEEK);
    expect(second?.kcalTarget).toBe(first?.kcalTarget);
    // It is no longer the first estimate.
    expect(second?.notes.map((n) => n.kind)).not.toContain('first');

    // A week later the phone's steps are in, and say much more: still at most 150 a week.
    await steps(addDays(NEXT_WEEK, -14), 21, 16_000);
    const third = await ensureWeeklyCheckIn(db, addDays(NEXT_WEEK, 7));
    expect(third?.tdeeSource).toBe('model');
    expect(Math.abs((third?.kcalTarget ?? 0) - (second?.kcalTarget ?? 0))).toBeLessThanOrEqual(150);
  });

  test('opening the app without a weight makes no check-in', async () => {
    expect(await ensureWeeklyCheckIn(db, DAY_ONE)).toBeNull();
  });
});
