import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { type CheckIn, ensureWeeklyCheckIn, listCheckIns, recalculateCheckIn } from '../checkin';
import { loadDynamicTdee } from '../dynamic-tdee';
import { dayEnergy } from '../logic/energy-model';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';
import { startProgram } from '../repo/programs-repo';
import { healthSettings } from '../settings';

const START = '2026-01-03'; // A Saturday: the first day of the week.
const BAND = { rateMinPct: 0.25, rateMaxPct: 0.5 };
/** This body burns that much more than the formulas say: what the app has to discover. */
const TRUE_FACTOR = 1.1;
const STEPS = 8000;

function lehmer(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

interface Week {
  checkIn: CheckIn;
  /** Real change in body mass that week, % of body weight. */
  ratePct: number;
}

/**
 * The whole engine through the database: a simulated person weighs in and
 * eats the app's target every day, with water swings, glycogen that follows
 * intake, and logging errors, for `weeks` weekly check-ins.
 */
async function liveWith(db: ReturnType<typeof createTestDb>, weeks: number, seed: number): Promise<Week[]> {
  const r = lehmer(seed);
  const settings = await healthSettings.load(db);
  const profile = { sex: settings.sex, age: 2026 - settings.birthYear, heightCm: settings.heightCm };
  await startProgram(db, {
    name: 'Bulk',
    type: 'bulk',
    startDate: START,
    startWeightKg: 75,
    ...BAND,
    plannedWeeks: 40,
    goalWeightKg: null,
    goalBfPct: null,
    notes: null,
  });

  let mass = 75;
  let water = 0;
  let glycogen = 0;
  let food = 2600;
  const out: Week[] = [];
  let weekMass = mass;
  for (let d = 0; d < weeks * 7; d++) {
    const date: IsoDate = addDays(START, d);
    water = 0.6 * water + 0.8 * 0.35 * normal(r);
    glycogen += (0.002 * (food - 2600) - glycogen) / 5;
    let scale = mass + water + glycogen + 0.2 * normal(r);
    if (r() < 0.03) scale += 1.2;
    await saveWeight(db, date, Math.round(scale * 10) / 10);
    await db.run('INSERT INTO activity_day (date, steps, synced_at) VALUES (?, ?, ?)', [date, STEPS, 'x']);

    if (d % 7 === 0) {
      const checkIn = await ensureWeeklyCheckIn(db, date);
      if (!checkIn) throw new Error('no check-in');
      if (d > 0) out.push({ checkIn, ratePct: ((mass - weekMass) / weekMass) * 100 });
      weekMass = mass;
      food = checkIn.kcalTarget ?? food;
    }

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
  return out;
}

const mean = (v: readonly number[]) => v.reduce((s, x) => s + x, 0) / v.length;

describe('the calorie engine, closed loop', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  });
  afterEach(() => db.close());

  test.each([11, 23, 37])('learns the real burn and lands in the program band (seed %i)', async (seed) => {
    const weeks = await liveWith(db, 24, seed);
    const targets = weeks.map((w) => w.checkIn.kcalTarget ?? 0);

    // Never more than the weekly maximum, whatever the scale did.
    for (let i = 1; i < targets.length; i++) {
      expect(Math.abs((targets[i] ?? 0) - (targets[i - 1] ?? 0))).toBeLessThanOrEqual(150);
    }

    const dynamic = await loadDynamicTdee(db, addDays(START, 7 * 23));
    expect(dynamic.factor).not.toBeNull();
    expect(Math.abs((dynamic.factor ?? 0) - TRUE_FACTOR)).toBeLessThan(0.05);

    // Over the last 8 weeks the gain is at about the planned rate (0.25–0.5 %/week).
    const rate = mean(weeks.slice(-8).map((w) => w.ratePct));
    expect(rate).toBeGreaterThan(0.2);
    expect(rate).toBeLessThan(0.55);
  });

  test('in the first weeks it does not calibrate on water: it plans from the formulas and says so', async () => {
    const weeks = await liveWith(db, 5, 11);
    expect(weeks.every((w) => w.checkIn.tdeeSource === 'model')).toBe(true);
    const third = weeks[2]?.checkIn;
    expect(third?.notes.find((n) => n.kind === 'confidence')).toMatchObject({ level: 'insufficient', marginKcal: null });
  });

  test('one bad day (spike on the scale, a binge) does not change the week\'s target', async () => {
    await liveWith(db, 16, 23);
    const today = addDays(START, 7 * 15);
    const before = (await listCheckIns(db)).find((c) => c.weekStart === today);

    const yesterday = addDays(today, -1);
    const last = await db.first<{ weight_kg: number }>('SELECT weight_kg FROM daily_log WHERE date = ?', [yesterday]);
    await saveWeight(db, yesterday, (last?.weight_kg ?? 0) + 2.5);
    await saveManualNutrition(db, yesterday, { kcal: 6000, proteinG: null, carbsG: null, fatG: null });
    const after = await recalculateCheckIn(db, today, new Date());

    expect(Math.abs((after.kcalTarget ?? 0) - (before?.kcalTarget ?? 0))).toBeLessThanOrEqual(50);
  });

  test('logging stops: the target holds and it says why; a stale factor is not updated', async () => {
    await liveWith(db, 12, 37);
    const lastWeek = (await listCheckIns(db))[0];
    const next = addDays(START, 7 * 14);
    const check = await recalculateCheckIn(db, next, new Date());

    expect(check.kcalTarget).toBe(lastWeek?.kcalTarget);
    expect(check.notes.some((n) => n.kind === 'held')).toBe(true);
    expect(check.notes.some((n) => n.kind === 'calibration')).toBe(false);
  });
});
