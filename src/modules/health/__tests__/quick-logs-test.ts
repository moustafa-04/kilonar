import { runMigrations } from '@/core/db/migrate';
import type { QuickLogState } from '@/core/modules/types';
import { barCount, loadQuickLogs } from '@/core/today/quick-logs';
import { createTestDb } from '@/test-utils/node-db';

import { healthMigrations } from '../migrations';
import { healthQuickLogs } from '../quick-logs';
import { insertCreatineTrial } from '../repo/creatine-repo';
import { saveWeight } from '../repo/daily-log-repo';
import { emptyDigestionDay, saveDigestionDay } from '../repo/digestion-repo';
import { saveMeasurement } from '../repo/measurements-repo';
import { saveManualNutrition } from '../repo/nutrition-repo';

const DATE = '2026-12-21';

describe("the day's bar", () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  });
  afterEach(() => db.close());

  const load = async () => {
    const now = await loadQuickLogs(db, healthQuickLogs, DATE);
    const states = Object.fromEntries(now.map((q) => [q.log.id.replace('health.', ''), q.state])) as Record<string, QuickLogState | undefined>;
    return { states, bar: barCount(now.filter((q) => q.log.plate)) };
  };
  const measure = (date: string, waistCm: number) =>
    saveMeasurement(db, { date, waistCm, neckCm: null, chestCm: null, armCm: null, thighCm: null, calfCm: null, waistState: 'relaxed', bowelState: null });

  test('an empty day with nothing connected: all of it is logged by hand, and sleep is not asked for', async () => {
    const { states, bar } = await load();
    expect(states).toMatchObject({
      weight: { status: 'open' },
      digestion: { status: 'open' },
      food: { status: 'open' },
      workout: { status: 'resting' },
      // Measuring starts when the person wants it to.
      tape: { status: 'resting' },
    });
    expect(states.sleep).toBeUndefined();
    expect(bar).toEqual({ on: 0, all: 3 });
    // No creatine trial running: nothing to take.
    expect(states.creatine).toBeUndefined();
  });

  test('sleep and food that came in from Health Connect lately are waited for, not asked for', async () => {
    await db.run("INSERT INTO activity_day (date, sleep_min, synced_at) VALUES ('2026-12-19', 440, 'x')");
    await db.run("INSERT INTO daily_log (date, kcal, nutrition_source, updated_at) VALUES ('2026-12-20', 2300, 'health_connect', 'x')");
    const { states, bar } = await load();
    expect(states).toMatchObject({ sleep: { status: 'waiting' }, food: { status: 'waiting' } });
    expect(bar).toEqual({ on: 0, all: 2 });
  });

  test('each thing logged shows its number and fills the bar', async () => {
    await db.run("INSERT INTO activity_day (date, sleep_min, synced_at) VALUES (?, 440, 'x')", [DATE]);
    await saveWeight(db, DATE, 77.3);
    await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: true, bloat: 0 });
    await saveManualNutrition(db, DATE, { kcal: 1240, proteinG: 80, carbsG: 150, fatG: 40 });
    await measure(DATE, 90);
    const { states, bar } = await load();
    expect(states).toMatchObject({
      sleep: { status: 'logged', value: '7:20' },
      weight: { status: 'logged', value: '77.3' },
      digestion: { status: 'logged', value: '0/5' },
      food: { status: 'logged', value: '1,240' },
      tape: { status: 'logged', value: '90' },
    });
    expect(bar).toEqual({ on: 5, all: 5 });
  });

  test('the tape rests between its days, with how long is left', async () => {
    await measure('2026-12-12', 90);
    const { states, bar } = await load();
    expect(states.tape).toMatchObject({ status: 'resting', value: '5 أيام' });
    expect(bar).toEqual({ on: 0, all: 3 });
  });

  test('creatine is one tap: taken, and tapped again not taken', async () => {
    await insertCreatineTrial(db, { startDate: '2026-12-15', baselineTdee: null, baselineSource: null });
    const creatine = healthQuickLogs.find((q) => q.id === 'health.creatine');
    expect((await load()).states.creatine?.status).toBe('open');
    await creatine?.toggle?.(db, DATE);
    expect((await load()).states.creatine?.status).toBe('logged');
    await creatine?.toggle?.(db, DATE);
    expect((await load()).states.creatine?.status).toBe('open');
  });
});
