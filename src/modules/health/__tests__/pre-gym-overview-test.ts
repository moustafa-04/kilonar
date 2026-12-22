import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { PlannedWorkout } from '@/core/modules/types';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { healthMigrations } from '../migrations';
import { loadPreGym } from '../pre-gym-overview';
import { saveManualNutrition } from '../repo/nutrition-repo';
import { healthSettings } from '../settings';

const DATE = '2026-10-26';
const PUSH: PlannedWorkout = { trainingDay: true, focus: 'push', title: 'الاثنين', startMin: 18 * 60 + 50, minutes: 75, done: false };

describe('the pre-gym briefing', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
    setActiveModules([{ id: 'gym', title: 'gym', migrations: [], plannedWorkout: async () => PUSH }]);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test("today's food and steps against the schedule's workout, in its window", async () => {
    await saveManualNutrition(db, DATE, { kcal: 1500, proteinG: 90, carbsG: 120, fatG: 40 });
    await db.run("INSERT INTO activity_day (date, steps, synced_at) VALUES (?, 12500, 'x')", [DATE]);
    const o = await loadPreGym(db, DATE, new Date(2026, 9, 26, 17, 0));
    expect(o).toMatchObject({ trainingDay: true, focus: 'push', title: 'الاثنين', chosen: false });
    expect(o.briefing).toMatchObject({ phase: 'window', carbs: { eatenG: 120 }, steps: { steps: 12500, extraCarbsG: 12.5 } });
    // No sodium logged: zero so far, and no usual yet from the sample.
    expect(o.briefing.sodium).toMatchObject({ eatenMg: 0, usualKnown: false });
    expect(o.briefing.carbs.targetG).toBeGreaterThan(130);
  });

  test('in the morning it waits; a rest day picked by hand turns it off for the day only', async () => {
    expect((await loadPreGym(db, DATE, new Date(2026, 9, 26, 9, 0))).briefing.phase).toBe('early');
    await healthSettings.save(db, 'preGymChoice', { date: DATE, focus: 'rest' });
    expect(await loadPreGym(db, DATE)).toMatchObject({ trainingDay: false, focus: null, chosen: true });
    expect(await loadPreGym(db, '2026-10-27')).toMatchObject({ trainingDay: true, chosen: false });
  });

  test('legs picked by hand: the bigger carb share', async () => {
    const push = await loadPreGym(db, DATE);
    await healthSettings.save(db, 'preGymChoice', { date: DATE, focus: 'legs' });
    const legs = await loadPreGym(db, DATE);
    expect(legs.focus).toBe('legs');
    expect(legs.briefing.carbs.targetG ?? 0).toBeGreaterThan(push.briefing.carbs.targetG ?? 0);
  });

  test('no gym module: not a training day', async () => {
    setActiveModules([]);
    expect(await loadPreGym(db, DATE)).toMatchObject({ trainingDay: false, focus: null, startMin: null });
  });
});
