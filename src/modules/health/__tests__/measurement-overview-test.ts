import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';

import { loadMeasurementDue, loadMeasurementOverview } from '../measurement-overview';
import { healthMigrations } from '../migrations';
import { deleteMeasurement, getMeasurement, saveMeasurement } from '../repo/measurements-repo';
import { healthSettings } from '../settings';

const empty = { waistCm: null, neckCm: null, chestCm: null, armCm: null, thighCm: null, calfCm: null };

describe('measurements', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await loadSample(db);
  });
  afterEach(() => db.close());

  test('latest, previous, waist warning, no body fat without neck, due in 7 days', async () => {
    const o = await loadMeasurementOverview(db, '2026-10-24');

    expect(o.latest).toMatchObject({ date: '2026-10-17', waistCm: 87, armCm: 35.8, neckCm: null });
    expect(o.previous?.date).toBe('2026-10-03');
    expect(o.bodyFat).toEqual([]);
    expect(o.composition).toMatchObject({ days: 14, waistChangeCm: 1, warn: true });
    expect(o.composition?.weightChangeKg).toBeGreaterThan(0);
    expect(o.daysUntilDue).toBe(7);
    expect(o.isBulk).toBe(true);
    expect(await loadMeasurementDue(db, '2026-10-31')).toBe(0);
  });

  test('adding the neck gives a body-fat estimate', async () => {
    await saveMeasurement(db, { ...empty, date: '2026-10-31', waistCm: 87.5, neckCm: 38 });
    const o = await loadMeasurementOverview(db, '2026-10-31');

    expect(o.bodyFat).toHaveLength(1);
    expect(o.bodyFat[0]?.date).toBe('2026-10-31');
    expect(o.bodyFat[0]?.pct).toBeGreaterThan(15);
    expect(o.daysUntilDue).toBe(14);
  });

  test('for a woman the estimate needs the hip as well', async () => {
    await healthSettings.save(db, 'sex', 'female');
    await saveMeasurement(db, { ...empty, date: '2026-10-31', waistCm: 75, neckCm: 32 });
    expect((await loadMeasurementOverview(db, '2026-10-31')).bodyFat).toEqual([]);
    await saveMeasurement(db, { ...empty, date: '2026-10-31', waistCm: 75, neckCm: 32, hipCm: 100 });
    const o = await loadMeasurementOverview(db, '2026-10-31');
    expect(o.sex).toBe('female');
    expect(o.bodyFat[0]?.pct).toBeGreaterThan(20);
  });

  test('saving the same day replaces it; delete removes it', async () => {
    await saveMeasurement(db, { ...empty, date: '2026-10-17', waistCm: 86.6 });
    expect(await getMeasurement(db, '2026-10-17')).toMatchObject({ waistCm: 86.6, armCm: null });

    await deleteMeasurement(db, '2026-10-17');
    expect(await getMeasurement(db, '2026-10-17')).toBeNull();
  });

  test('rejects an empty or impossible measurement', async () => {
    await expect(saveMeasurement(db, { ...empty, date: '2026-10-24' })).rejects.toThrow('at least one');
    await expect(saveMeasurement(db, { ...empty, date: '2026-10-24', waistCm: 890 })).rejects.toThrow('out of range');
  });

  test('never measured: due now', async () => {
    const fresh = createTestDb();
    await runMigrations(fresh, [{ id: 'health', migrations: healthMigrations }]);
    expect(await loadMeasurementDue(fresh, '2026-10-24')).toBeNull();
    fresh.close();
  });
});
