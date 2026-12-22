import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import { coreSettings, loadFeatures } from '@/core/settings/core-settings';
import { createTestDb } from '@/test-utils/node-db';

import { ensureWeeklyCheckIn, listCheckIns } from '../../checkin';
import { healthMigrations } from '../../migrations';
import { listWeighIns, saveWeight } from '../../repo/daily-log-repo';
import { saveManualNutrition } from '../../repo/nutrition-repo';
import { listPrograms } from '../../repo/programs-repo';
import { healthSettings } from '../../settings';
import { ACTIVITY_DAY } from '../../tables';
import { applySetup, applyTraining, finishSetup, loadSetupPlan, setupSettings } from '../apply';
import { EMPTY_DRAFT, readBody, readDay, readGoal, type SetupDraft } from '../draft';

const DAY = '2027-01-06' as IsoDate; // A Wednesday.
const DRAFT: SetupDraft = {
  ...EMPTY_DRAFT,
  sex: 'male',
  birthYear: '1990',
  heightCm: '178',
  weightKg: '92',
  goal: 'cut',
  goalWeightKg: '83',
  activity: 'light',
  trainingDays: 3,
};

function answers(draft: SetupDraft) {
  const body = readBody(draft, 2027);
  if (typeof body !== 'object') throw new Error(body);
  const goal = readGoal(draft, body, 2027);
  if (typeof goal !== 'object') throw new Error(goal);
  const day = readDay(draft);
  if (typeof day !== 'object') throw new Error(day);
  return { body, goal, day };
}

describe('finishing the setup', () => {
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

  test('the answers become the settings, the first weigh-in, a program and a target', async () => {
    await applySetup(db, answers(DRAFT), DAY);
    expect(await healthSettings.load(db)).toMatchObject({ sex: 'male', birthYear: 1990, heightCm: 178, activityLevel: 'light', trainingDaysPerWeek: 3 });
    // The phone's week starts on Monday (jest.setup.js).
    expect((await coreSettings.load(db)).weekStartDay).toBe(1);
    expect(await listWeighIns(db)).toEqual([{ date: DAY, weightKg: 92 }]);
    expect(await listPrograms(db)).toMatchObject([{ type: 'cut', name: 'خسارة الدهون', startDate: DAY, goalWeightKg: 83, plannedWeeks: null }]);

    const plan = await loadSetupPlan(db, DAY);
    expect(plan).toMatchObject({ type: 'cut', kcal: 2160, fromSteps: false, atMinimum: false, goalKg: 83 });
    // What the page says adds up: the pace asked for, and the day it arrives.
    expect(plan?.kgPerWeek).toBeCloseTo(-0.575, 2);
    // 9 kg at about 0.6 a week.
    expect(plan?.arrival).toBe('2027-05-02');
    expect(plan?.macros?.proteinG.min).toBeGreaterThan(130);
  });

  test('going back and changing an answer replaces the first plan', async () => {
    await applySetup(db, answers(DRAFT), DAY);
    await applySetup(db, answers({ ...DRAFT, weightKg: '91', goal: 'maintain' }), DAY);
    expect(await listPrograms(db)).toMatchObject([{ type: 'maintain', startWeightKg: 91, endDate: null }]);
    expect(await listWeighIns(db)).toEqual([{ date: DAY, weightKg: 91 }]);
    expect(await listCheckIns(db)).toHaveLength(1);
    const plan = await loadSetupPlan(db, DAY);
    expect(plan).toMatchObject({ type: 'maintain', goalKg: null, arrival: null });
    expect(Math.abs(plan?.kgPerWeek ?? 1)).toBeLessThan(0.02);
  });

  test('steps read just before make the estimate the person’s own', async () => {
    for (let i = 1; i <= 28; i++) {
      await db.run(`INSERT INTO ${ACTIVITY_DAY} (date, steps, synced_at) VALUES (?, 9000, 'x')`, [addDays(DAY, -i)]);
    }
    await applySetup(db, answers(DRAFT), DAY);
    expect((await loadSetupPlan(db, DAY))?.fromSteps).toBe(true);
  });

  test('at the minimum it says so, and gives the later date', async () => {
    const small: SetupDraft = {
      ...DRAFT,
      sex: 'female',
      birthYear: '1980',
      heightCm: '158',
      weightKg: '60',
      goalWeightKg: '54',
      pace: 'fast',
      activity: 'sitting',
      trainingDays: 0,
    };
    await applySetup(db, answers(small), DAY);
    const plan = await loadSetupPlan(db, DAY);
    expect(plan).toMatchObject({ kcal: 1200, atMinimum: true });
    const asked = addDays(DAY, Math.round((answers(small).goal.weeks ?? 0) * 7));
    expect(plan?.arrival && plan.arrival > asked).toBe(true);
  });

  test('the gym tab follows the training days; the setup shows once', async () => {
    await applyTraining(db, { activityLevel: 'light', trainingDays: 0 });
    expect(await loadFeatures(db)).not.toContain('gym');
    await applyTraining(db, { activityLevel: 'light', trainingDays: 2 });
    expect(await loadFeatures(db)).toContain('gym');

    await setupSettings.save(db, 'draft', { answers: DRAFT, step: 3 });
    await finishSetup(db, new Date('2027-01-06T10:00:00Z'));
    expect((await coreSettings.load(db)).setupDoneAt).toBe('2027-01-06T10:00:00.000Z');
    expect((await setupSettings.load(db)).draft).toBeNull();
  });

  // The last page promises it: "after three weeks… after about six".
  test('the scale corrects the target after three weeks, and measures the burn after about six', async () => {
    await applySetup(db, answers(DRAFT), DAY);
    // Really burns 2,400: loses more slowly than planned on what the app says to eat.
    const burn = 2400;
    let kg = 92;
    const weeks: { week: number; source: string | null; corrected: boolean }[] = [];
    for (let d = 1; d <= 70; d++) {
      const date = addDays(DAY, d);
      const checkIn = await ensureWeeklyCheckIn(db, date);
      if (checkIn && checkIn.weekStart === date) {
        weeks.push({ week: d / 7, source: checkIn.tdeeSource, corrected: checkIn.notes.some((n) => n.kind === 'rate') });
      }
      const eaten = (checkIn?.kcalTarget ?? 2000) + [60, -80, 20, 0, -40, 90, -50][d % 7]!;
      kg += (eaten - burn) / 7700;
      await saveWeight(db, date, Math.round((kg + [0.2, -0.3, 0.1, 0, -0.2, 0.3, -0.1][d % 7]!) * 10) / 10);
      await saveManualNutrition(db, date, { kcal: eaten, proteinG: null, carbsG: null, fatG: null });
    }
    const corrected = weeks.find((w) => w.corrected)?.week ?? 99;
    expect(corrected).toBeGreaterThan(2.9);
    expect(corrected).toBeLessThan(4.1);
    const measured = weeks.find((w) => w.source === 'scale' || w.source === 'calibrated')?.week ?? 99;
    expect(measured).toBeGreaterThan(4.5);
    expect(measured).toBeLessThan(6.5);
    // And by then it is close to the truth, where the formula was 400 off.
    const last = (await listCheckIns(db))[0];
    expect(Math.abs((last?.tdee ?? 0) - burn)).toBeLessThan(150);
  });
});
