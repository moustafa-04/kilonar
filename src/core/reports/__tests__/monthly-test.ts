import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';
import { gymModule } from '@/modules/gym';
import { CSV } from '@/modules/gym/__tests__/fixture';
import { importHevy } from '@/modules/gym/hevy/import';
import { parseHevyCsv } from '@/modules/gym/hevy/parse-hevy';
import { healthModule } from '@/modules/health';

import { ensureLastMonthReport, generateReport, getReport, listReports, monthRange, previousMonth } from '../monthly';

describe('month helpers', () => {
  test('monthRange and previousMonth', () => {
    expect(monthRange('2026-10')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(previousMonth('2026-11-02')).toBe('2026-10');
    expect(previousMonth('2027-01-01')).toBe('2026-12');
  });
});

describe('monthly report', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    const modules = [healthModule, gymModule];
    setActiveModules(modules);
    await runMigrations(db, modules);
    await loadSample(db);
    await importHevy(db, parseHevyCsv(CSV));
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test('every module adds its section; the running month is marked partial', async () => {
    const report = await generateReport(db, '2026-10', '2026-10-24');

    expect(report).toMatchObject({ month: '2026-10', from: '2026-10-01', to: '2026-10-24', complete: false });
    expect(report.sections.map((s) => s.id)).toEqual(['health', 'gym']);
    const health = report.sections[0];
    expect(health?.items.map((i) => i.label)).toEqual(
      expect.arrayContaining(['الوزن الاتجاهي', 'الخصر', 'متوسط السعرات']),
    );
    const gym = report.sections[1];
    expect(gym?.items[0]).toMatchObject({ label: 'أيام التمرين', value: '2' });
  });

  test('on the first run of November, October is written once as final', async () => {
    const report = await ensureLastMonthReport(db, '2026-11-01', new Date('2026-11-01T08:00:00Z'));
    expect(report).toMatchObject({ month: '2026-10', to: '2026-10-31', complete: true });
    expect((await getReport(db, '2026-10'))?.complete).toBe(true);

    expect(await ensureLastMonthReport(db, '2026-11-02')).toBeNull();
    expect(await listReports(db)).toHaveLength(1);
  });

  test('a month with no data writes nothing', async () => {
    expect(await ensureLastMonthReport(db, '2025-07-01')).toBeNull();
  });
});
