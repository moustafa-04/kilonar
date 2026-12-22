import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { AppModule, LiftSet } from '@/core/modules/types';
import { createTestDb } from '@/test-utils/node-db';

import { type CheckIn, ensureWeeklyCheckIn } from '../checkin';
import { loadCreatineOverview, startCreatineTrial } from '../creatine-overview';
import { healthModule } from '../index';
import { dayEnergy } from '../logic/energy-model';
import { healthMigrations } from '../migrations';
import { endCreatineTrial, listCreatineDoses, listCreatineTrials, setCreatineDose } from '../repo/creatine-repo';
import { saveWeight } from '../repo/daily-log-repo';
import { saveMeasurement } from '../repo/measurements-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';
import { startProgram } from '../repo/programs-repo';
import { healthSettings } from '../settings';
import { loadWeightOverview } from '../weight-overview';

type TestDb = ReturnType<typeof createTestDb>;

const START = '2026-01-03'; // A Saturday: the first day of the week.
const TRUE_FACTOR = 1.1;
const STEPS = 8000;
/** The trial starts here, once the app has calibrated. */
const TRIAL_DAY = 14 * 7;

function lehmer(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

const measure = (db: TestDb, date: IsoDate, cm: number) =>
  saveMeasurement(db, { date, waistCm: cm, neckCm: null, chestCm: null, armCm: null, thighCm: null, calfCm: null });

interface Life {
  seed: number;
  weeks: number;
  /** Real water after `n` days on creatine. */
  water?: (n: number) => number;
  /** false: the water is there, but the app doesn't know about any trial. */
  trial?: boolean;
  /** Waist growth by the second measurement. */
  waistGrowthCm?: number;
}

/** A person eating the app's target, as in the calorie engine test, who starts creatine in week 15. */
async function live(db: TestDb, { seed, weeks, water = () => 0, trial = true, waistGrowthCm = 0 }: Life): Promise<CheckIn[]> {
  const r = lehmer(seed);
  const settings = await healthSettings.load(db);
  const profile = { sex: settings.sex, age: 2026 - settings.birthYear, heightCm: settings.heightCm };
  await startProgram(db, {
    name: 'Bulk',
    type: 'bulk',
    startDate: START,
    startWeightKg: 75,
    rateMinPct: 0.25,
    rateMaxPct: 0.5,
    plannedWeeks: 60,
    goalWeightKg: null,
    goalBfPct: null,
    notes: null,
  });

  let mass = 75;
  let swing = 0;
  let glycogen = 0;
  let food = 2600;
  const checkIns: CheckIn[] = [];
  for (let d = 0; d < weeks * 7; d++) {
    const date: IsoDate = addDays(START, d);
    swing = 0.6 * swing + 0.28 * normal(r);
    glycogen += (0.002 * (food - 2600) - glycogen) / 5;
    const onCreatine = d >= TRIAL_DAY ? water(d - TRIAL_DAY + 1) : 0;
    let scale = mass + swing + glycogen + onCreatine + 0.2 * normal(r);
    if (r() < 0.03) scale += 1.2;
    await saveWeight(db, date, Math.round(scale * 10) / 10);
    await db.run('INSERT INTO activity_day (date, steps, synced_at) VALUES (?, ?, ?)', [date, STEPS, 'x']);

    if (d % 7 === 0) {
      const checkIn = await ensureWeeklyCheckIn(db, date);
      if (!checkIn) throw new Error('no check-in');
      checkIns.push(checkIn);
      food = checkIn.kcalTarget ?? food;
    }
    if (trial && d === TRIAL_DAY) {
      await measure(db, date, 88);
      await startCreatineTrial(db, date);
    }
    if (trial && d === TRIAL_DAY + 13) await measure(db, date, 88 + waistGrowthCm);

    const eaten = food + 150 * normal(r);
    await saveManualNutrition(db, date, { kcal: Math.round(eaten), proteinG: null, carbsG: null, fatG: null });
    const burned =
      TRUE_FACTOR *
      (dayEnergy({
        date,
        weightKg: mass,
        profile,
        bodyFatPct: null,
        steps: STEPS,
        workouts: [],
        intakeKcal: eaten,
        typicalIntakeKcal: null,
      }).raw ?? 0);
    mass += (eaten - burned) / 7700;
  }
  return checkIns;
}

const ramp = (kg: number, days: number) => (n: number) => (kg * Math.min(n, days)) / days;
const WEEKS = 24;

async function run(life: Omit<Life, 'weeks'>, weeks = WEEKS): Promise<{ targets: number[]; db: TestDb }> {
  const db = createTestDb();
  await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  const checkIns = await live(db, { ...life, weeks });
  return { targets: checkIns.map((c) => c.kcalTarget ?? 0), db };
}

/** The weeks after the trial starts. */
const after = (targets: readonly number[]) => targets.slice(TRIAL_DAY / 7 + 1);
const lowest = (a: readonly number[], b: readonly number[]) => Math.min(...a.map((v, i) => v - (b[i] ?? 0)));
const meanGap = (a: readonly number[], b: readonly number[]) => a.reduce((s, v, i) => s + v - (b[i] ?? 0), 0) / a.length;

describe('creatine water and the calorie engine, closed loop', () => {
  afterEach(() => setActiveModules([]));

  test.each([11, 23, 37])('1 kg of water in 2 weeks: the target stays, and without the trial it falls (seed %i)', async (seed) => {
    const none = await run({ seed, trial: false });
    const blind = await run({ seed, trial: false, water: ramp(1, 14) });
    const guarded = await run({ seed, water: ramp(1, 14) });
    const reference = after(none.targets);

    // Unprotected, the jump reads as a lower expenditure and asks for less food for weeks.
    expect(lowest(after(blind.targets), reference)).toBeLessThanOrEqual(-70);
    expect(meanGap(after(blind.targets), reference)).toBeLessThan(-30);
    // Protected, it asks for nothing beyond the week-to-week noise of the same person without water.
    expect(lowest(after(guarded.targets), reference)).toBeGreaterThanOrEqual(-60);
    expect(meanGap(after(guarded.targets), reference)).toBeGreaterThanOrEqual(0);

    none.db.close();
    blind.db.close();
    guarded.db.close();
  }, 120_000);

  test('water over 4 weeks is contained too', async () => {
    const none = await run({ seed: 23, trial: false });
    const guarded = await run({ seed: 23, water: ramp(1, 28) });
    expect(lowest(after(guarded.targets), after(none.targets))).toBeGreaterThanOrEqual(-60);
    none.db.close();
    guarded.db.close();
  }, 120_000);

  test('starting a trial with no water at all changes next to nothing', async () => {
    const none = await run({ seed: 23, trial: false });
    const dry = await run({ seed: 23 });
    expect(Math.abs(meanGap(after(dry.targets), after(none.targets)))).toBeLessThanOrEqual(40);
    none.db.close();
    dry.db.close();
  }, 120_000);

  test('the shown trend keeps the water, what reads energy from it does not', async () => {
    // Two weeks in: the jump is under way.
    const { db } = await run({ seed: 11, water: ramp(1, 14) }, TRIAL_DAY / 7 + 2);
    const o = await loadWeightOverview(db, addDays(START, TRIAL_DAY + 13));
    expect(o.waterKg).toBeGreaterThan(0.5);
    expect(o.waterKg).toBeLessThanOrEqual(1.5);
    expect(o.energyTrend.at(-1)?.trendKg ?? 99).toBeLessThan((o.trend.at(-1)?.trendKg ?? 0) - 0.2);
    expect(o.energyRate?.pctPerWeek ?? 99).toBeLessThan((o.rate?.pctPerWeek ?? 0) - 0.2);
    db.close();
  }, 120_000);

  test('a growing waist: the same jump is not water, and counts in full', async () => {
    const { db } = await run({ seed: 11, water: ramp(1, 14), waistGrowthCm: 2 });
    const o = await loadWeightOverview(db, addDays(START, TRIAL_DAY + 40));
    expect(o.waterKg).toBe(0);
    expect(o.energyTrend.at(-1)?.trendKg).toBeCloseTo(o.trend.at(-1)?.trendKg ?? 0);
    db.close();
  }, 120_000);

  test('the week says so when water was left out', async () => {
    const { db } = await run({ seed: 37, water: ramp(1, 14) });
    const week = await db.first<{ target_notes: string }>('SELECT target_notes FROM weekly_checkins WHERE week_start = ?', [
      addDays(START, TRIAL_DAY + 21),
    ]);
    expect(JSON.parse(week?.target_notes ?? '[]').some((n: { kind: string }) => n.kind === 'creatineWater')).toBe(true);
    db.close();
  }, 120_000);
});

describe('the trial', () => {
  let db: TestDb;
  const TODAY = '2026-03-01';
  const day = (n: number) => addDays(TODAY, n - 1);

  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  /** Weights and food from 3 weeks before the start, waist stable, water as planted. */
  async function bodyWith(waterKg: number, days: number) {
    for (let n = -30; n <= days; n++) {
      const w = n < 1 ? 0 : (waterKg * Math.min(n, 14)) / 14;
      await saveWeight(db, day(n), Math.round((80 + w) * 100) / 100);
      await saveManualNutrition(db, day(n), { kcal: 2500, proteinG: null, carbsG: null, fatG: null });
    }
    await measure(db, day(-1), 88);
  }

  const lifts = (better: boolean): AppModule => ({
    id: 'lifts',
    title: 'lifts',
    migrations: [],
    liftSets: async (_db, from, to) => {
      const sets: LiftSet[] = [];
      for (let d = from; d <= to; d = addDays(d, 7)) {
        const reps = better && d >= day(17) ? 10 : 8;
        for (const series of ['a', 'b', 'c', 'd']) sets.push({ date: d, series, weightKg: 80, reps, e1rm: 80 * (1 + reps / 30) });
      }
      return sets;
    },
  });

  async function startWithDoses(days: number) {
    await startCreatineTrial(db, day(1), new Date());
    for (let n = 1; n <= days; n++) await setCreatineDose(db, day(n), true);
  }

  test('before any trial the card offers one', async () => {
    expect(await loadCreatineOverview(db, TODAY)).toEqual({ date: TODAY, latest: null, onToday: true });
  });

  test('starting keeps the expenditure from before the water, once', async () => {
    await bodyWith(0, 0);
    await startProgram(db, {
      name: 'Bulk',
      type: 'bulk',
      startDate: day(-30),
      startWeightKg: 80,
      rateMinPct: 0.25,
      rateMaxPct: 0.5,
      plannedWeeks: 20,
      goalWeightKg: null,
      goalBfPct: null,
      notes: null,
    });
    await startCreatineTrial(db, day(1));
    await startCreatineTrial(db, day(2));
    const trials = await listCreatineTrials(db);
    expect(trials).toHaveLength(1);
    expect(trials[0]?.baselineTdee).toBeGreaterThan(1000);
    expect(trials[0]?.baselineSource).not.toBeNull();
  });

  test('a clear response: water plus more reps at the same loads', async () => {
    await bodyWith(1.1, 28);
    await startWithDoses(28);
    await db.run('UPDATE creatine_trials SET baseline_tdee = 2500');
    await measure(db, day(21), 88);
    setActiveModules([lifts(true)]);

    const early = await loadCreatineOverview(db, day(10));
    expect(early.latest?.verdict).toMatchObject({ state: 'waiting' });
    expect(early.latest?.performance).toBeNull();

    const o = await loadCreatineOverview(db, day(29));
    expect(o.latest?.verdict).toMatchObject({ state: 'ready', kind: 'responder', final: true });
    expect(o.latest?.saturation.saturatedOn).toBe(day(17));
    expect(o.latest?.waterKg).toBeCloseTo(1.1, 0);
  });

  test('nothing at all after a faithful month: not a responder', async () => {
    await bodyWith(0, 28);
    await startWithDoses(28);
    await db.run('UPDATE creatine_trials SET baseline_tdee = 2500');
    await measure(db, day(21), 88);
    setActiveModules([lifts(false)]);
    const o = await loadCreatineOverview(db, day(29));
    expect(o.latest?.verdict).toMatchObject({ state: 'ready', kind: 'nonResponder', final: true });
  });

  test('no workouts and no second waist: it names what it needs', async () => {
    await bodyWith(1, 28);
    await startWithDoses(28);
    await db.run('UPDATE creatine_trials SET baseline_tdee = 2500');
    const o = await loadCreatineOverview(db, day(29));
    expect(o.latest?.verdict).toEqual({ state: 'missing', missing: ['waist', 'workouts'] });
    expect(o.latest?.waistDue).toBe(true);
  });

  test('the dose button toggles', async () => {
    await setCreatineDose(db, day(1), true);
    expect(await listCreatineDoses(db)).toEqual(new Set([day(1)]));
    await setCreatineDose(db, day(1), false);
    expect((await listCreatineDoses(db)).size).toBe(0);
  });

  test('ending: a mistaken start leaves no trace; a real one stays, then leaves Today', async () => {
    await startCreatineTrial(db, day(1));
    const mistaken = (await listCreatineTrials(db))[0];
    if (!mistaken) throw new Error('no trial');
    await endCreatineTrial(db, mistaken, day(1));
    expect(await listCreatineTrials(db)).toHaveLength(0);

    await startWithDoses(5);
    const real = (await listCreatineTrials(db))[0];
    if (!real) throw new Error('no trial');
    await endCreatineTrial(db, real, day(5));
    expect((await loadCreatineOverview(db, day(10))).onToday).toBe(true);
    expect((await loadCreatineOverview(db, day(19))).onToday).toBe(true);
    expect((await loadCreatineOverview(db, day(20))).onToday).toBe(false);
  });

  test('backups include the trial', () => {
    expect(healthModule.backupTables).toEqual(expect.arrayContaining(['creatine_trials', 'creatine_doses']));
  });
});
