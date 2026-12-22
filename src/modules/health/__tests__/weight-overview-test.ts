import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { healthMigrations } from '../migrations';
import { isValidWeight, listWeighIns, saveWeight } from '../repo/daily-log-repo';
import { buildWeightChart } from '../weight-chart-data';
import { loadWeightOverview } from '../weight-overview';

describe('weight overview', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  test('on 2026-10-24 (no weigh-in yet) the default is the last weight', async () => {
    const o = await loadWeightOverview(db, '2026-10-24');

    expect(o.todayKg).toBeNull();
    expect(o.previousKg).toBe(75.5);
    expect(o.trend).toHaveLength(22);
    expect(o.trend.at(-1)?.date).toBe('2026-10-24');
    expect(o.trendChangeKg).toBe(0);
    expect(o.program?.name).toBe('Lean bulk');
    expect(o.weekStartDay).toBe(6);
  });

  test('the trend rises through the bulk and the rate is positive', async () => {
    const o = await loadWeightOverview(db, '2026-10-23');
    const trendKg = o.trend.at(-1)?.trendKg ?? 0;

    expect(trendKg).toBeGreaterThan(74.8);
    expect(trendKg).toBeLessThan(75.8);
    expect(o.rate?.windowDays).toBe(14);
    expect(o.rate?.kgPerWeek).toBeGreaterThan(0);
  });

  test('the pace is judged from the program’s fourth week, after the first weeks’ water', async () => {
    const early = await loadWeightOverview(db, '2026-10-23');
    expect(early.rate).not.toBeNull();
    expect(early).toMatchObject({ verdict: null, judgedFrom: '2026-10-24' });
    const on = await loadWeightOverview(db, '2026-10-24');
    expect(on.verdict).not.toBeNull();
    expect(on.judgedFrom).toBeNull();
  });

  test('saving today’s weight updates the overview and keeps the day’s calories', async () => {
    await saveWeight(db, '2026-10-22', 76.5);
    await saveWeight(db, '2026-10-24', 75.9);
    const o = await loadWeightOverview(db, '2026-10-24');

    expect(o.todayKg).toBe(75.9);
    expect(o.previousKg).toBe(75.5);
    expect(o.trendChangeKg).toBeGreaterThan(0);
    expect((await listWeighIns(db)).length).toBe(22);
    const row = await db.first<{ weight_kg: number; kcal: number }>(
      "SELECT weight_kg, kcal FROM daily_log WHERE date = '2026-10-22'",
    );
    expect(row).toEqual({ weight_kg: 76.5, kcal: 2250 });
  });

  test('rejects impossible weights', async () => {
    expect(isValidWeight(7.5)).toBe(false);
    expect(isValidWeight(75.5)).toBe(true);
    await expect(saveWeight(db, '2026-10-24', 755)).rejects.toThrow('out of range');
  });

  test('chart data: "all" starts at the first weigh-in, "month" covers 30 days', async () => {
    const o = await loadWeightOverview(db, '2026-10-24');
    const all = buildWeightChart(o, 'all');

    expect(all?.rangeStart).toBe('2026-10-03');
    expect(all?.dots).toHaveLength(21);
    expect(all?.trend).toHaveLength(22);
    expect(all?.phases).toEqual([{ type: 'bulk', from: 0, to: 21 }]);
    expect(all?.bands[0]?.points).toHaveLength(22);

    const month = buildWeightChart(o, 'month');
    expect(month?.rangeStart).toBe('2026-10-03');
  });
});
