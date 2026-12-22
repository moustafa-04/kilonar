import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { type CheckIn, computeCheckIn, ensureWeeklyCheckIn, recalculateCheckIn, saveCheckIn } from '../checkin';
import { loadFluctuation, loadFluctuationGuard } from '../fluctuation-overview';
import { runHealthSync, type HealthSource } from '../healthconnect/sync';
import { dayEnergy } from '../logic/energy-model';
import { healthMigrations } from '../migrations';
import { saveWeight } from '../repo/daily-log-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';
import { startProgram } from '../repo/programs-repo';
import { healthSettings } from '../settings';

type TestDb = ReturnType<typeof createTestDb>;

const START = '2026-01-03'; // A Saturday: the first day of the week.
const STEPS = 8000;

function lehmer(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

async function freshDb(): Promise<TestDb> {
  const db = createTestDb();
  await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  return db;
}

interface Life {
  seed: number;
  weeks: number;
  /** Extra on the scale on day `d`. */
  extra?: (d: number) => number;
  guard?: boolean;
}

/** A person eating the app's target through the real engine, as in the calorie engine test. */
async function live(db: TestDb, { seed, weeks, extra = () => 0, guard = false }: Life) {
  const r = lehmer(seed);
  const settings = await healthSettings.load(db);
  await healthSettings.save(db, 'fluctuationGuardOn', guard);
  const profile = { sex: settings.sex, age: 22, heightCm: settings.heightCm };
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
  const masses: number[] = [];
  for (let d = 0; d < weeks * 7; d++) {
    const date: IsoDate = addDays(START, d);
    swing = 0.6 * swing + 0.28 * normal(r);
    glycogen += (0.002 * (food - 2600) - glycogen) / 5;
    let weight = mass + swing + glycogen + extra(d) + 0.2 * normal(r);
    if (r() < 0.03) weight += 1.2;
    await saveWeight(db, date, Math.round(weight * 10) / 10);
    await db.run('INSERT INTO activity_day (date, steps, synced_at) VALUES (?, ?, ?)', [date, STEPS, 'x']);
    if (d % 7 === 0) {
      const checkIn = await ensureWeeklyCheckIn(db, date);
      if (!checkIn) throw new Error('no check-in');
      checkIns.push(checkIn);
      masses.push(mass);
      food = checkIn.kcalTarget ?? food;
    }
    const eaten = food + 150 * normal(r);
    await saveManualNutrition(db, date, { kcal: Math.round(eaten), proteinG: null, carbsG: null, fatG: null });
    const burned =
      1.1 *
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
  return { checkIns, masses };
}

const movement = (checkIns: readonly CheckIn[]) => {
  const targets = checkIns.slice(4).map((c) => c.kcalTarget ?? 0);
  return targets.slice(1).reduce((sum, t, i) => sum + Math.abs(t - (targets[i] ?? 0)), 0);
};

/** Water and the like for 2–4 days, about every 3 weeks: kept apart from the rest of the randomness. */
function retention(seed: number, kg: number): (d: number) => number {
  const r = lehmer(seed + 1234567);
  const bumps = new Map<number, number>();
  for (let d = 30 + Math.floor(r() * 7); d < 400; d += 14 + Math.floor(r() * 14)) {
    const size = kg * (0.8 + 0.4 * r());
    const length = 2 + Math.floor(r() * 3);
    for (let i = 0; i < length; i++) bumps.set(d + i, size);
  }
  return (d) => bumps.get(d) ?? 0;
}

describe('the guard through the whole engine', () => {
  test('off by default: nothing changes until it has been seen and switched on', async () => {
    const db = await freshDb();
    expect((await healthSettings.load(db)).fluctuationGuardOn).toBe(false);
    db.close();
  });

  test.each([11, 23, 37])('with regular fluctuations the target moves less, and the real rate stays (seed %i)', async (seed) => {
    const off = await freshDb();
    const on = await freshDb();
    const a = await live(off, { seed, weeks: 30, extra: retention(seed, 1.5) });
    const b = await live(on, { seed, weeks: 30, extra: retention(seed, 1.5), guard: true });

    expect(movement(b.checkIns)).toBeLessThanOrEqual(movement(a.checkIns) + 40);
    // Holding for a week at a time must not cost the bulk.
    const rate = (m: readonly number[]) => (((m.at(-1) ?? 0) / (m[8] ?? 1) - 1) * 100) / (m.length - 9);
    expect(rate(b.masses)).toBeGreaterThan(0.2);
    expect(rate(b.masses)).toBeLessThan(0.55);
    expect(Math.abs(rate(b.masses) - rate(a.masses))).toBeLessThan(0.1);
    off.close();
    on.close();
  }, 120_000);

  /** Weeks 1–6 quietly, then the scale jumps 2.5 kg in the days before the check-in on day 42. */
  async function jumpBeforeCheckIn(guard: boolean, stays = false) {
    const db = await freshDb();
    await live(db, { seed: 37, weeks: 6, guard });
    for (const d of [39, 40, 41]) await saveWeight(db, addDays(START, d), 80);
    const checkIn = await computeCheckIn(db, addDays(START, 42));
    return { db, checkIn, stays };
  }

  test('a sudden jump just before the check-in asks for less food, unless the guard holds it', async () => {
    const off = await jumpBeforeCheckIn(false);
    const on = await jumpBeforeCheckIn(true);

    const note = off.checkIn.notes.find((n) => n.kind === 'fluctuation');
    expect(note).toMatchObject({ direction: 'up', held: false });
    expect(off.checkIn.kcalTarget ?? 0).toBeLessThan(off.checkIn.previousTarget ?? 0);

    expect(on.checkIn.kcalTarget).toBe(on.checkIn.previousTarget);
    expect(on.checkIn.notes.find((n) => n.kind === 'fluctuation')).toMatchObject({ direction: 'up', held: true });
    off.db.close();
    on.db.close();
  }, 60_000);

  test('a jump that stays is held for at most a week, and then the target follows it', async () => {
    const db = await freshDb();
    await live(db, { seed: 37, weeks: 6, guard: true });
    for (let d = 39; d <= 41; d++) await saveWeight(db, addDays(START, d), 80);
    const held = await computeCheckIn(db, addDays(START, 42));
    await saveCheckIn(db, held);
    expect(held.notes.some((n) => n.kind === 'fluctuation')).toBe(true);

    // Still up a week later: it is no longer temporary.
    for (let d = 42; d <= 48; d++) await saveWeight(db, addDays(START, d), 80);
    const next = await recalculateCheckIn(db, addDays(START, 49));
    expect(next.notes.some((n) => n.kind === 'fluctuation')).toBe(false);
    expect(next.kcalTarget ?? 0).toBeLessThan(held.kcalTarget ?? 0);
    db.close();
  }, 60_000);

  test('the switch reports what it would have done on the real check-ins', async () => {
    const db = await freshDb();
    await live(db, { seed: 11, weeks: 12, extra: retention(11, 1.5) });
    const guard = await loadFluctuationGuard(db, addDays(START, 7 * 12));
    expect(guard.on).toBe(false);
    expect(guard.replay.weeks).toBeGreaterThanOrEqual(4);
    expect(guard.replay.enough).toBe(true);
    db.close();
  }, 60_000);
});

describe('what the card reads', () => {
  test('nothing on an ordinary day; on a jump, causes sized from the food already logged', async () => {
    const db = await freshDb();
    const today = addDays(START, 40);
    for (let n = 0; n <= 40; n++) {
      const date = addDays(START, n);
      await saveWeight(db, date, Math.round((75 + n * 0.03 + (n % 2 ? 0.1 : -0.1)) * 100) / 100);
      await db.run('UPDATE daily_log SET kcal = 2800, carbs_g = ?, sodium_mg = 3000 WHERE date = ?', [n === 39 ? 500 : 300, date]);
    }
    expect((await loadFluctuation(db, addDays(START, 38))).episode).toBeNull();

    await saveWeight(db, today, 77.8);
    const o = await loadFluctuation(db, today);
    expect(o.episode).toMatchObject({ from: today, direction: 'up' });
    expect(o.causes.map((c) => c.kind)).toEqual(expect.arrayContaining(['carbs', 'gut', 'dailyNoise']));
    expect(o.guardOn).toBe(false);
    db.close();
  });
});

describe('sodium from Health Connect', () => {
  const source = (sodiumMg: number | null): HealthSource => ({
    granted: new Set(['nutrition']),
    nutritionByDay: async () => [{ date: '2026-03-01', kcal: 2800, proteinG: 150, carbsG: 300, fatG: 80, sodiumMg }],
    stepsByDay: async () => [],
    restingHrByDay: async () => [],
    sleepSessions: async () => [],
    heartRateBpms: async () => [],
  });

  test('it is stored when shared, and left empty when not', async () => {
    const db = await freshDb();
    await runHealthSync(db, source(3100.4), '2026-03-01', new Date('2026-03-01T08:00:00'));
    expect(await db.first('SELECT sodium_mg FROM daily_log WHERE date = ?', ['2026-03-01'])).toEqual({ sodium_mg: 3100 });

    await runHealthSync(db, source(null), '2026-03-01', new Date('2026-03-01T10:00:00'));
    expect(await db.first('SELECT sodium_mg FROM daily_log WHERE date = ?', ['2026-03-01'])).toEqual({ sodium_mg: null });
    db.close();
  });
});
