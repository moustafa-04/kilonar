import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample, SAMPLE } from '@/test-utils/sample-bulk';

import { healthBrief } from '../brief';
import { loadProgramForecast } from '../forecast-overview';
import { advanceNextStep, loadPhasePlan } from '../phase-plan-overview';
import { savePlannedPhase } from '../repo/phase-plan-repo';
import { excludedTodayText } from '../limit-guard-text';
import { navyBodyFatPct, navyWaistCm } from '../logic/body-fat';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveMeasurement } from '../repo/measurements-repo';
import { getCurrentProgram, startProgram, updateProgram } from '../repo/programs-repo';
import { saveUnreliableDay } from '../repo/unreliable-days-repo';
import { healthSettings } from '../settings';
import type { Measurement } from '../types';

const empty = { waistCm: null, neckCm: null, chestCm: null, armCm: null, thighCm: null, calfCm: null };
type Db = ReturnType<typeof createTestDb>;

async function setGoals(db: Db, goalWeightKg: number | null, goalBfPct: number | null) {
  const program = await getCurrentProgram(db);
  if (!program) throw new Error('no program');
  const { id, endDate: _endDate, ...input } = program;
  await updateProgram(db, id, { ...input, goalWeightKg, goalBfPct });
  return id;
}

describe('where the program is heading', () => {
  let db: Db;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  test('the sample bulk: the weight at its planned end, no goals yet, body fat waiting for the neck', async () => {
    const f = await loadProgramForecast(db, '2026-10-24');
    // 16 weeks from 3 October.
    expect(f?.weight.end?.date).toBe('2027-01-22');
    expect(f?.weight.ratePct).not.toBeNull();
    expect(f?.weight.end?.minKg).toBeLessThan(f?.weight.end?.maxKg ?? 0);
    expect(f?.weight.goal).toBeNull();
    expect(f).toMatchObject({ fat: null, fatMissing: 'neck', stop: { what: 'end', date: '2027-01-22' }, guard: { fat: null, goal: null } });
  });

  test('in the program’s first weeks no pace is read from the scale, only the target’s', async () => {
    await setGoals(db, 80, null);
    const early = await loadProgramForecast(db, '2026-10-23');
    expect(early).toMatchObject({ judgedFrom: '2026-10-24', weight: { ratePct: null, goal: { weightKg: 80, current: null } } });
    expect(early?.weight.goal?.band.map((a) => a.kind)).toEqual(['on', 'on']);
    expect(await loadProgramForecast(db, '2026-10-24')).toMatchObject({ judgedFrom: null, weight: { goal: { current: { kind: 'on' } } } });
  });

  test('with goals and a neck: the body fat from the clean waist average, its pace from the settled measurements', async () => {
    for (let d = '2026-10-24'; d <= '2026-10-31'; d = addDays(d, 1)) await saveWeight(db, d, 75.8);
    await saveMeasurement(db, { ...empty, date: '2026-10-31', waistCm: 87.6, neckCm: 38 });
    await setGoals(db, 80, 23);

    const f = await loadProgramForecast(db, '2026-11-01');
    // None of the three says relaxed or bloated, so each counts the same: 3 October 86, 17 October 87, 31 October 87.6.
    const average = (86 + 87 + 87.6) / 3;
    expect(f?.guard.waist).toMatchObject({ cm: expect.closeTo(average, 8), count: 3, date: '2026-10-17', recentWorth: 0.5, enough: false });
    expect(f?.fat?.pct).toBeCloseTo(navyBodyFatPct({ sex: 'male', heightCm: SAMPLE.heightCm, waistCm: average, neckCm: 38, hipCm: null }) ?? 0, 8);
    // 17 to 31 October: 0.6 cm in 14 days; the measurement of 3 October is before the transition ended.
    expect(f?.fat).toMatchObject({ waistCmPerMonth: expect.closeTo((0.6 / 14) * 30, 5), rough: true, limit: { pct: 23, arrival: { kind: 'on' } } });
    expect(f?.weight.goal).toMatchObject({ weightKg: 80, band: [{ kind: 'on' }, { kind: 'on' }] });
    expect(f?.fatMissing).toBeNull();
    expect(f?.guard.fat?.status).toBe('clear');
  });

  test('no weigh-in for over a week: the pace is not used', async () => {
    const f = await loadProgramForecast(db, '2026-11-10');
    expect(f?.weight).toMatchObject({ ratePct: null, end: { currentKg: null } });
  });

  test('no program: nothing', async () => {
    await db.run('DELETE FROM programs');
    expect(await loadProgramForecast(db, '2026-10-24')).toBeNull();
  });
});

describe('the limit alerts stand on clean numbers only', () => {
  // A neck of 40.5 cm at 175 cm: 20% body fat is a waist of ≈ 91.6 cm.
  const NECK = 40.5;
  const LIMIT_CM = navyWaistCm(20, { sex: 'male', heightCm: SAMPLE.heightCm, neckCm: NECK, hipCm: null }) ?? 0;
  const waist = (date: IsoDate, cm: number, waistState: Measurement['waistState']) =>
    saveMeasurement(db, { ...empty, date, waistCm: cm, neckCm: NECK, waistState });
  /** A flat 76 kg from the program's start: the trend sits at 76 and doesn't move. */
  const flatWeights = async (to: IsoDate) => {
    for (let d = '2026-10-03'; d <= to; d = addDays(d, 1)) await saveWeight(db, d, 76);
  };
  const briefLine = async (date: IsoDate) => (await healthBrief.load(db, date)).find((i) => i.id === 'health.forecast');

  let db: Db;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test('أ. a 1.6 kg jump the morning after a salty day: left out of the trend, no alert', async () => {
    await flatWeights('2026-11-22');
    await setGoals(db, 76.1, null);
    // Two weeks around 2,500 mg, then 4,000 mg (1.6× the usual) the day before the jump.
    for (let d = '2026-11-08'; d <= '2026-11-21'; d = addDays(d, 1)) await db.run('UPDATE daily_log SET sodium_mg = 2500 WHERE date = ?', [d]);
    await db.run('UPDATE daily_log SET sodium_mg = 4000 WHERE date = ?', ['2026-11-22']);
    await saveWeight(db, '2026-11-23', 77.6);

    const f = await loadProgramForecast(db, '2026-11-23');
    expect(f?.guard.todayWeight).toEqual(['salt']);
    expect(f?.guard.trendKg).toBeCloseTo(76, 5);
    expect(f?.guard.goal).toEqual({ status: 'clear', streakDays: 0 });
    expect(excludedTodayText(f!.guard, '2026-11-23')).toBe('قراءة اليوم مستبعدة: ملح أمس');
    expect(f?.next).toBeNull();
    expect(await briefLine('2026-11-23')).toBeUndefined();

    // The same jump after a normal day counts: the trend crosses 76.1, but one day isn't five, so only the heads-up.
    await db.run('UPDATE daily_log SET sodium_mg = 2500 WHERE date = ?', ['2026-11-22']);
    const counted = await loadProgramForecast(db, '2026-11-23');
    expect(counted?.guard.trendKg).toBeCloseTo(76.16, 5);
    expect(counted?.guard.goal).toEqual({ status: 'near', streakDays: 1 });
    expect(counted?.next).toBeNull();
    expect(await briefLine('2026-11-23')).toMatchObject({ tone: 'neutral', priority: 40 });
  });

  test('ب. a bloated 92 with two clean 89s: the clean average stays under the limit', async () => {
    await flatWeights('2026-11-23');
    await setGoals(db, 80, 20);
    await waist('2026-11-20', 89, 'relaxed');
    await waist('2026-11-22', 89, 'relaxed');
    await waist('2026-11-23', 92, 'bloated');

    const f = await loadProgramForecast(db, '2026-11-23');
    // 17 October's 87 (unmarked, half) fills the third place: (89 + 89 + 87 / 2) / 2.5.
    expect(f?.guard.waist).toMatchObject({ cm: expect.closeTo(88.6, 8), count: 3, recentWorth: 2, enough: false });
    expect(f?.guard.waist?.cm).toBeLessThan(LIMIT_CM);
    expect(f?.guard.excludedWaist).toEqual({ date: '2026-11-23', cm: 92, reasons: ['bloated'] });
    expect(f?.fat?.pct).toBeLessThan(20);
    expect(f?.fat?.limit?.arrival?.kind).not.toBe('reached');
    expect(f?.guard.fat).toEqual({ status: 'clear', streakDays: 0 });
    expect(f?.next).toBeNull();
    expect(await briefLine('2026-11-23')).toBeUndefined();
  });

  test('ج. the clean trend and the clean waist past the limit 5 days running: the alert, what it stands on, and the next phase', async () => {
    await flatWeights('2026-11-22');
    // The trend has been at 76, over this goal, for weeks.
    await setGoals(db, 75.5, 20);
    // 92 relaxed three times: the average of the last three clean measurements is 92 from 18 November.
    await waist('2026-11-14', 92, 'relaxed');
    await waist('2026-11-16', 92, 'relaxed');
    await waist('2026-11-18', 92, 'relaxed');

    const f = await loadProgramForecast(db, '2026-11-22');
    expect(f?.guard.waist).toMatchObject({ cm: 92, count: 3, recentWorth: 3, enough: true });
    expect(f?.guard.fat).toEqual({ status: 'confirmed', streakDays: 5 });
    expect(f?.guard.goal?.status).toBe('confirmed');
    expect(f?.next).toMatchObject({ kind: 'miniCut', program: { type: 'cut', plannedWeeks: 6, startDate: '2026-11-22' } });

    const line = await briefLine('2026-11-22');
    expect(line).toMatchObject({ priority: 65, tone: 'warning', section: 'body.plan' });
    expect(line?.text).toContain('جهّز المرحلة التالية');
    expect(line?.detail).toContain('الوزن الاتجاهي النظيف');
    expect(line?.detail).toContain('متوسط الخصر النظيف 92.0 سم من 3 قياسات');

    // Starting the mini-cut ends the bulk, and the alert with it.
    if (!f?.next) throw new Error('no next phase');
    await startProgram(db, { ...f.next.program, name: 'تنشيف قصير' });
    expect(await getCurrentProgram(db)).toMatchObject({ type: 'cut', startDate: '2026-11-22', name: 'تنشيف قصير' });
    expect((await loadProgramForecast(db, '2026-11-22'))?.next).toBeNull();
  });

  test('ج. with a plan: the limit before the bulk ends offers to bring the next phase forward; nothing moves until it is chosen', async () => {
    await flatWeights('2026-11-22');
    await setGoals(db, null, 20);
    await waist('2026-11-14', 92, 'relaxed');
    await waist('2026-11-16', 92, 'relaxed');
    await waist('2026-11-18', 92, 'relaxed');
    await savePlannedPhase(db, { name: 'قطع ناعم', kind: 'cut', startDate: '2027-02-08', endDate: null, rateMinPct: -0.5, rateMaxPct: -0.25 });

    const f = await loadProgramForecast(db, '2026-11-22');
    expect(f?.guard.fat?.status).toBe('confirmed');
    // No suggestion of its own: the plan's next phase, offered.
    expect(f?.next).toBeNull();
    expect(f?.advance).toEqual({ name: 'قطع ناعم', startDate: '2027-02-08' });
    expect((await briefLine('2026-11-22'))?.text).toBe('وصلت إلى حدّ الدهون قبل نهاية المرحلة: تقدّم «قطع ناعم» إلى الغد؟');
    // Nothing moved by itself.
    expect((await loadPhasePlan(db, '2026-11-22')).next?.step.startDate).toBe('2027-02-08');

    // Chosen: it starts tomorrow.
    expect((await advanceNextStep(db, '2026-11-22'))?.startDate).toBe('2026-11-23');
    expect((await loadPhasePlan(db, '2026-11-22')).next).toMatchObject({ step: { phase: { name: 'قطع ناعم' } }, startsIn: 1 });
    expect((await loadProgramForecast(db, '2026-11-22'))?.advance).toBeNull();
  });

  test('ج. four days at the limit is not five: only the gentle heads-up, and a day marked unreliable says why', async () => {
    await flatWeights('2026-11-21');
    await setGoals(db, 80, 20);
    await waist('2026-11-14', 92, 'relaxed');
    await waist('2026-11-16', 92, 'relaxed');
    await waist('2026-11-18', 92, 'relaxed');
    await saveUnreliableDay(db, '2026-11-21', ['sick']);

    const f = await loadProgramForecast(db, '2026-11-21');
    expect(f?.guard.fat).toEqual({ status: 'near', streakDays: 4 });
    expect(f?.guard.todayWeight).toEqual(['unreliable']);
    expect(f?.next).toBeNull();
    const line = await briefLine('2026-11-21');
    expect(line).toMatchObject({ tone: 'neutral', priority: 40 });
    expect(line?.text).toContain('تابع القياسات النظيفة');
    expect(line?.detail).toContain('قراءة اليوم مستبعدة: يوم غير موثوق (مرض)');
  });

  test('د. the phase kept on by hand: no alert and no next phase until the chosen day, the numbers still there', async () => {
    await flatWeights('2026-11-22');
    const programId = await setGoals(db, 75.5, 20);
    await waist('2026-11-14', 92, 'relaxed');
    await waist('2026-11-16', 92, 'relaxed');
    await waist('2026-11-18', 92, 'relaxed');
    await healthSettings.save(db, 'phaseHold', { programId, until: '2026-12-15' });

    const f = await loadProgramForecast(db, '2026-11-22');
    expect(f?.guard).toMatchObject({ holdUntil: '2026-12-15', fat: { status: 'held', streakDays: 5 }, goal: { status: 'held' } });
    expect(f?.guard.waist?.cm).toBe(92);
    expect(f?.next).toBeNull();
    expect(await briefLine('2026-11-22')).toBeUndefined();

    // Once the day has passed, or for another program, it no longer holds.
    await healthSettings.save(db, 'phaseHold', { programId, until: '2026-11-21' });
    expect((await loadProgramForecast(db, '2026-11-22'))?.guard.fat?.status).toBe('confirmed');
    await healthSettings.save(db, 'phaseHold', { programId: programId + 1, until: '2026-12-15' });
    expect((await loadProgramForecast(db, '2026-11-22'))?.next?.kind).toBe('miniCut');
  });
});
