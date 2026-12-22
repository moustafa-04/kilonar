import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { healthBrief } from '../brief';
import { ensureWeeklyCheckIn, getCheckIn } from '../checkin';
import { loadDailyTarget } from '../daily-target-overview';
import { healthMigrations } from '../migrations';
import { advanceNextStep, applyDuePhases, loadPhasePlan, loadPhaseStrip } from '../phase-plan-overview';
import { getProgramRamp, listPlannedPhases, savePlannedPhase, validatePhase } from '../repo/phase-plan-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';
import { getCurrentProgram, listPrograms } from '../repo/programs-repo';

const cut = { name: 'قطع', kind: 'cut' as const, endDate: null, rateMinPct: -1, rateMaxPct: -0.5 };

describe('planned phases start on their day', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    // The sample's lean bulk from 2026-10-03; weeks start on Saturday.
    await loadSample(db);
  });
  afterEach(() => db.close());

  test('nothing starts before its day', async () => {
    await savePlannedPhase(db, { ...cut, startDate: '2026-11-03' });
    expect(await applyDuePhases(db, '2026-11-02')).toBe(0);
    expect((await getCurrentProgram(db))?.name).toBe('Lean bulk');
  });

  test('mid-week: the phase becomes the program, the bulk ends the day before, and the week is recomputed', async () => {
    const first = await ensureWeeklyCheckIn(db, '2026-10-24');
    const before = await ensureWeeklyCheckIn(db, '2026-10-31');
    expect(before?.programId).toBe(1);
    await savePlannedPhase(db, { ...cut, startDate: '2026-11-03' });

    expect(await applyDuePhases(db, '2026-11-03')).toBe(1);
    const programs = await listPrograms(db);
    expect(programs.map((p) => [p.name, p.type, p.startDate, p.endDate])).toEqual([
      ['Lean bulk', 'bulk', '2026-10-03', '2026-11-02'],
      ['قطع', 'cut', '2026-11-03', null],
    ]);
    const now = programs[1];
    expect((await listPlannedPhases(db))[0]?.programId).toBe(now?.id);

    // The week's target is the cut's, not held to the weekly 150 kcal cap.
    const week = await getCheckIn(db, '2026-10-31');
    expect(week?.programId).toBe(now?.id);
    expect((first?.kcalTarget ?? 0) - (week?.kcalTarget ?? 0)).toBeGreaterThan(300);
    expect(week?.notes.some((n) => n.kind === 'capped')).toBe(false);

    // Run again: nothing more to start.
    expect(await applyDuePhases(db, '2026-11-04')).toBe(0);
  });

  test('ب. the calories move into the new phase over 4 days, not at once', async () => {
    await ensureWeeklyCheckIn(db, '2026-10-31');
    const bulkKcal = (await getCheckIn(db, '2026-10-31'))?.kcalTarget ?? 0;
    await savePlannedPhase(db, { ...cut, startDate: '2026-11-03' });
    await applyDuePhases(db, '2026-11-03');
    const cutKcal = (await getCheckIn(db, '2026-10-31'))?.kcalTarget ?? 0;
    expect(bulkKcal - cutKcal).toBeGreaterThan(300);
    expect(await getProgramRamp(db, 2)).toEqual({ programId: 2, fromKcal: bulkKcal, days: 4 });

    // Nothing eaten is logged: no balance to shift the day, only the ramp.
    const bases = [];
    for (const date of ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']) {
      const day = await loadDailyTarget(db, date);
      bases.push(day.balance?.baseKcal ?? 0);
      if (date !== '2026-11-06') expect(day.ramp).toMatchObject({ days: 4 });
    }
    const step = (bulkKcal - cutKcal) / 4;
    expect(bases[0]).toBeCloseTo(bulkKcal - step, 5);
    expect(bases[1]).toBeCloseTo(bulkKcal - 2 * step, 5);
    expect(bases[2]).toBeCloseTo(bulkKcal - 3 * step, 5);
    expect(bases[3]).toBe(cutKcal);
    expect((await loadDailyTarget(db, '2026-11-06')).ramp).toBeNull();
    // Every day in between, never a jump of the whole difference.
    for (let i = 1; i < bases.length; i++) expect(Math.abs((bases[i] ?? 0) - (bases[i - 1] ?? 0))).toBeLessThan(bulkKcal - cutKcal);
  });

  test("the day's balance starts again with the new phase, against each day's step", async () => {
    await ensureWeeklyCheckIn(db, '2026-10-31');
    for (const date of ['2026-10-31', '2026-11-01', '2026-11-02']) {
      await saveManualNutrition(db, date, { kcal: 4000, proteinG: null, carbsG: null, fatG: null });
    }
    await savePlannedPhase(db, { ...cut, startDate: '2026-11-03' });
    await applyDuePhases(db, '2026-11-03');
    const firstDay = (await loadDailyTarget(db, '2026-11-03')).balance?.baseKcal ?? 0;
    await saveManualNutrition(db, '2026-11-03', { kcal: Math.round(firstDay) + 100, proteinG: null, carbsG: null, fatG: null });

    const day = await loadDailyTarget(db, '2026-11-04');
    expect(day.balance?.balanceKcal).toBeCloseTo(100 + (Math.round(firstDay) - firstDay), 5);
    expect(day.balance?.unknownDays).toEqual([]);
  });

  test('the brief counts down the last week, and says so on the day', async () => {
    await ensureWeeklyCheckIn(db, '2026-10-24');
    await savePlannedPhase(db, { ...cut, startDate: '2026-11-03' });
    const soon = (await healthBrief.load(db, '2026-10-30')).find((i) => i.id === 'health.phasePlan');
    expect(soon?.text).toBe('بعد 4 أيام تبدأ «قطع»: السعرات تنتقل وحدها وبالتدريج');
    expect((await healthBrief.load(db, '2026-10-20')).some((i) => i.id === 'health.phasePlan')).toBe(false);

    await applyDuePhases(db, '2026-11-03');
    const today = (await healthBrief.load(db, '2026-11-03')).find((i) => i.id === 'health.phasePlan');
    expect(today?.text).toMatch(/^اليوم بدأت «قطع»: هدف اليوم [\d,]+ سعرة، وينتقل بالتدريج$/);
  });

  test('a last day leaves a gap of maintenance until the next phase', async () => {
    await savePlannedPhase(db, { ...cut, startDate: '2026-11-03', endDate: '2026-11-09' });
    await savePlannedPhase(db, { ...cut, name: 'قطع 2', startDate: '2026-11-14' });
    expect(await applyDuePhases(db, '2026-11-10')).toBe(2);
    expect(await getCurrentProgram(db)).toMatchObject({ name: 'تثبيت الوزن', type: 'maintain', startDate: '2026-11-10', rateMinPct: -0.1, rateMaxPct: 0.1 });
    expect(await loadPhaseStrip(db, '2026-11-10')).toEqual({ name: 'تثبيت الوزن', next: { name: 'قطع 2', startsIn: 4 } });
    expect(await applyDuePhases(db, '2026-11-14')).toBe(1);
    expect((await getCurrentProgram(db))?.name).toBe('قطع 2');
  });

  test('validation: name, rate, a last day after the first, no two phases on one day, no overlap', async () => {
    await savePlannedPhase(db, { ...cut, startDate: '2026-11-10', endDate: '2026-11-30' });
    const others = await listPlannedPhases(db);
    expect(validatePhase({ ...cut, startDate: '2026-11-10' }, others)).toBe('date');
    expect(validatePhase({ ...cut, name: ' ', startDate: addDays('2026-11-10', 1) }, others)).toBe('name');
    expect(validatePhase({ ...cut, rateMinPct: -3, startDate: '2026-12-01' }, others)).toBe('rate');
    expect(validatePhase({ ...cut, startDate: '2026-12-05', endDate: '2026-12-01' }, others)).toBe('end');
    expect(validatePhase({ ...cut, startDate: '2026-11-20' }, others)).toBe('overlap');
    expect(validatePhase({ ...cut, startDate: '2026-11-01', endDate: '2026-11-12' }, others)).toBe('overlap');
    expect(validatePhase({ ...cut, startDate: '2026-12-01' }, others)).toBeNull();
  });
});

describe('a bulk with a plan after it', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  /** The running bulk until 31 January, then a week with nothing planned before a cut. */
  const plan = async () => {
    const bulk = { name: 'Lean bulk', kind: 'bulk' as const, startDate: '2026-10-03', endDate: '2027-01-31', rateMinPct: 0.25, rateMaxPct: 0.5 };
    await savePlannedPhase(db, bulk, null, 1);
    await savePlannedPhase(db, { ...cut, startDate: '2027-02-08' });
  };

  test('the bulk runs to its last day, then a week of maintenance until the cut', async () => {
    await plan();
    const timeline = await loadPhasePlan(db, '2026-12-09');
    expect(timeline.current).toMatchObject({ program: { name: 'Lean bulk' }, endDate: '2027-01-31', daysLeft: 54 });
    expect(timeline.next).toMatchObject({ step: { kind: 'gap', startDate: '2027-02-01' }, startsIn: 54 });
    expect(await loadPhaseStrip(db, '2026-12-09')).toEqual({ name: 'Lean bulk', next: { name: 'تثبيت الوزن', startsIn: 54 } });
  });

  test('bringing the next step forward: the bulk ends today and the gap starts tomorrow', async () => {
    await plan();
    expect((await advanceNextStep(db, '2026-12-20'))?.startDate).toBe('2026-12-21');
    expect((await listPlannedPhases(db))[0]?.endDate).toBe('2026-12-20');
    expect((await loadPhasePlan(db, '2026-12-20')).next).toMatchObject({ step: { kind: 'gap', startDate: '2026-12-21' }, startsIn: 1 });
  });
});
