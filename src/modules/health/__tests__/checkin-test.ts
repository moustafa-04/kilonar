import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { ensureWeeklyCheckIn, getCurrentTarget, recalculateCheckIn } from '../checkin';
import { loadEnergyOverview } from '../energy-overview';
import { dailyKcalForRate } from '../logic/calorie-target';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveMeasurement } from '../repo/measurements-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';
import {
  getCurrentProgram,
  listPrograms,
  startProgram,
  validateProgram,
  type ProgramInput,
} from '../repo/programs-repo';
import { healthSettings } from '../settings';

describe('weekly check-in', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  test('first check-in on Saturday 2026-10-24 uses data through Friday', async () => {
    const c = await ensureWeeklyCheckIn(db, '2026-10-24', new Date('2026-10-24T08:00:00Z'));

    // The bulk started 10-03: its first two weeks are skipped, leaving too few days for the scale.
    expect(c).toMatchObject({ weekStart: '2026-10-24', previousTarget: null, tdeeConfidence: 'insufficient', programId: 1 });
    expect(c?.tdee).toBeGreaterThan(1800);
    expect(c?.tdee).toBeLessThan(3500);
    // No previous target: exactly TDEE + the smart surplus, rounded to 10.
    // The waist +1 cm (10-03 → 10-17) is from the bulk's first two weeks, so it doesn't count.
    expect(c?.notes.some((n) => n.kind === 'waist')).toBe(false);
    expect(c?.notes[0]).toMatchObject({ kind: 'base', ratePct: 0.375, kcal: dailyKcalForRate(0.375, c?.trendKg ?? 0) });
    const expected = Math.round(((c?.tdee ?? 0) + (c?.surplusKcal ?? 0)) / 10) * 10;
    expect(c?.kcalTarget).toBe(expected);
    expect(c?.verdict).not.toBeNull();
    expect(await getCurrentTarget(db, '2026-10-26')).toBe(expected);
  });

  test('the same week is not recomputed by ensure, but is by recalculate', async () => {
    const first = await ensureWeeklyCheckIn(db, '2026-10-24', new Date('2026-10-24T08:00:00Z'));
    const again = await ensureWeeklyCheckIn(db, '2026-10-27', new Date('2026-10-27T08:00:00Z'));
    expect(again?.createdAt).toBe(first?.createdAt);

    const recalculated = await recalculateCheckIn(db, '2026-10-27', new Date('2026-10-27T08:00:00Z'));
    expect(recalculated.weekStart).toBe('2026-10-24');
    expect(recalculated.createdAt).toBe('2026-10-27T08:00:00.000Z');
  });

  test('a cut stops asking for a deficit once the weight is under the healthy range, whatever last week’s target was', async () => {
    const start = '2026-10-24';
    const cut: ProgramInput = {
      name: 'cut',
      type: 'cut',
      startDate: addDays(start, -30),
      startWeightKg: 62,
      rateMinPct: -0.75,
      rateMaxPct: -0.5,
      plannedWeeks: null,
      goalWeightKg: null,
      goalBfPct: null,
      notes: null,
    };
    await healthSettings.save(db, 'heightCm', 178);
    await db.run('DELETE FROM programs');
    await db.run('DELETE FROM daily_log');
    await startProgram(db, cut);
    for (let i = 30; i > 0; i--) await saveWeight(db, addDays(start, -i), 60.5);
    const above = await recalculateCheckIn(db, start, new Date(`${start}T08:00:00Z`));
    expect(above.surplusKcal).toBeLessThan(-150);
    expect(above.kcalTarget).toBeLessThan(above.tdee ?? 0);

    // Healthy from 59 kg up at 178 cm.
    for (let i = 0; i < 25; i++) await saveWeight(db, addDays(start, i), 57.5);
    const below = await recalculateCheckIn(db, addDays(start, 28), new Date('2026-11-21T08:00:00Z'));
    expect(below.trendKg).toBeLessThan(59);
    expect(below.surplusKcal).toBe(0);
    expect(below.notes.map((n) => n.kind)).toContain('underweight');
    // At once, not 150 kcal a week at a time.
    expect(Math.abs((below.kcalTarget ?? 0) - (below.tdee ?? 0))).toBeLessThanOrEqual(5);
  });

  test('a waist jump from one tape before the bathroom cuts no calories; the same jump after it does', async () => {
    await db.run("UPDATE programs SET start_date = '2026-08-01'");
    await db.run('DELETE FROM measurements');
    const tape = (date: string, waistCm: number, bowelState: 'before' | 'after' | null) =>
      saveMeasurement(db, { date, waistCm, bowelState, neckCm: 38, chestCm: null, armCm: null, thighCm: null, calfCm: null });
    await tape('2026-09-20', 88, null);
    await tape('2026-10-04', 88.1, null);

    await tape('2026-10-18', 90, 'after');
    const cut = await recalculateCheckIn(db, '2026-10-24');
    expect(cut.notes.some((n) => n.kind === 'waist')).toBe(true);

    await tape('2026-10-18', 90, 'before');
    const waits = await recalculateCheckIn(db, '2026-10-24');
    expect(waits.notes.some((n) => n.kind === 'waist')).toBe(false);
    expect(waits.notes.some((n) => n.kind === 'waistUnconfirmed')).toBe(true);
    expect(waits.surplusKcal).toBeGreaterThan(cut.surplusKcal ?? 0);

    // Two days later the tape says the same: now it counts.
    await tape('2026-10-20', 90.1, 'before');
    expect((await recalculateCheckIn(db, '2026-10-24')).notes.some((n) => n.kind === 'waist')).toBe(true);
  });

  test('next week the target moves at most 150 kcal', async () => {
    await db.run("UPDATE programs SET start_date = '2026-08-01'");
    const first = await ensureWeeklyCheckIn(db, '2026-10-24');
    // Enough days now for the scale, and the sample's light eating reads as a far lower TDEE than the first guess.
    for (let i = 0; i < 7; i++) {
      const date = addDays('2026-10-24', i);
      await saveWeight(db, date, 75.5);
      await saveManualNutrition(db, date, { kcal: 2800, proteinG: null, carbsG: null, fatG: null });
    }
    const next = await ensureWeeklyCheckIn(db, '2026-10-31');

    expect(next?.tdeeSource).toBe('scale');
    expect(next?.previousTarget).toBe(first?.kcalTarget);
    expect(next?.kcalTarget).toBe((first?.kcalTarget ?? 0) - 150);
    expect(next?.notes.some((n) => n.kind === 'capped')).toBe(true);
  });

  test('energy overview: live TDEE flags 10-23 (no calories), projection to the planned end', async () => {
    await ensureWeeklyCheckIn(db, '2026-10-24');
    const e = await loadEnergyOverview(db, '2026-10-24');

    expect(e.estimate?.missingDates).toEqual(['2026-10-23']);
    expect(e.target).toBe(e.checkIn?.kcalTarget);
    // 16 planned weeks from 2026-10-03 → last day 2027-01-22.
    expect(e.projectionEnd?.date).toBe('2027-01-22');
    expect(e.projectionEnd?.weightKg).toBeGreaterThan(e.trendKg ?? Infinity);
  });
});

describe('programs', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  const cut: ProgramInput = {
    name: 'Mini cut',
    type: 'cut',
    startDate: '2026-11-01',
    startWeightKg: 77,
    rateMinPct: -1,
    rateMaxPct: -0.5,
    plannedWeeks: 6,
    goalWeightKg: 74,
    goalBfPct: null,
    notes: null,
  };

  test('starting a new program ends the current one the day before and keeps it in history', async () => {
    await startProgram(db, cut);

    const programs = await listPrograms(db);
    expect(programs.map((p) => [p.name, p.endDate])).toEqual([
      ['Lean bulk', '2026-10-31'],
      ['Mini cut', null],
    ]);
    expect((await getCurrentProgram(db))?.name).toBe('Mini cut');
  });

  test('a new program starting the same day replaces the running one', async () => {
    await startProgram(db, { ...cut, startDate: '2026-10-03' });
    expect((await listPrograms(db)).map((p) => p.name)).toEqual(['Mini cut']);
  });

  test('validation', () => {
    expect(validateProgram(cut)).toBeNull();
    expect(validateProgram({ ...cut, name: ' ' })).toBe('name');
    expect(validateProgram({ ...cut, startWeightKg: 7 })).toBe('startWeight');
    expect(validateProgram({ ...cut, rateMinPct: -3 })).toBe('rate');
    expect(validateProgram({ ...cut, plannedWeeks: 2.5 })).toBe('plannedWeeks');
    expect(validateProgram({ ...cut, goalBfPct: 70 })).toBe('goalBf');
    expect(validateProgram({ ...cut, goalWeightKg: cut.startWeightKg + 3 })).toBe('goalSide');
    expect(validateProgram({ ...cut, type: 'bulk', goalWeightKg: cut.startWeightKg - 3 })).toBe('goalSide');
    expect(validateProgram({ ...cut, type: 'bulk', goalWeightKg: cut.startWeightKg + 3 })).toBeNull();
  });
});
