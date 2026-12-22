import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { AppModule, LiftSession } from '@/core/modules/types';
import { createTestDb } from '@/test-utils/node-db';
import { healthModule } from '@/modules/health';
import { saveWeight } from '@/modules/health/repo/daily-log-repo';
import { saveManualNutrition } from '@/modules/health/repo/nutrition-repo';
import { patternsModule } from '@/modules/patterns';

import { generateReport } from '../monthly';

const END = '2026-10-31';

/** A training module without Hevy: three main lifts getting stronger, every 3 days. */
const lifts: AppModule = {
  id: 'lifts',
  title: 'lifts',
  migrations: [],
  liftSessions: async (_db, from, to) => {
    const out: LiftSession[] = [];
    for (let i = 0; i < 100; i++) {
      const date = addDays(END, -i * 3);
      if (date < from || date > to) continue;
      for (const series of ['bench', 'row', 'squat']) {
        out.push({ date, series, label: series, e1rm: 120 - i * 0.2, volumeKg: 3000, main: true });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  },
  // High-carb days (the day before) are stronger: see the carbs below.
  trainingSignals: async (_db, from, to) => {
    const out = [];
    for (let i = 0; i < 40; i++) {
      const date = addDays(END, -i * 3);
      if (date >= from && date <= to) out.push({ date, index: i % 2 ? 0.96 : 1.0, samples: 3 });
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  },
};

describe('the monthly report also covers', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    const modules = [healthModule, patternsModule, lifts];
    setActiveModules(modules);
    await runMigrations(db, modules);
    for (let i = 0; i < 125; i++) {
      const date = addDays(END, -i);
      await saveWeight(db, date, 78 - i * 0.03);
      // The day before session k (k sessions back) is i = 3k + 1; even sessions are the strong ones.
      const session = (i - 1) / 3;
      const carbs = Number.isInteger(session) && session >= 0 && session % 2 === 0 ? 400 : 200;
      await saveManualNutrition(db, date, { kcal: 2800, proteinG: 150, carbsG: carbs, fatG: 70 });
      const [y, m, d] = addDays(date, -1).split('-').map(Number);
      const start = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, 23, 40).toISOString();
      await db.run('INSERT INTO activity_day (date, sleep_min, sleep_start, sleep_end, synced_at) VALUES (?, ?, ?, ?, ?)', [
        date,
        450,
        start,
        new Date(Date.parse(start) + 450 * 60_000).toISOString(),
        'x',
      ]);
    }
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test('surplus efficiency, sleep regularity and carbs vs training', async () => {
    const report = await generateReport(db, '2026-10', '2026-11-02');
    const items = report.sections.flatMap((s) => s.items);
    const find = (label: string) => items.find((i) => i.label === label);

    expect(find('كفاءة الفائض')).toMatchObject({ value: 'الزيادة إلى العضل', tone: 'success' });
    expect(find('انتظام النوم')).toMatchObject({ value: '100', tone: 'success' });
    expect(find('انتظام النوم')?.detail).toContain('منتظم');
    expect(find('انتظام النوم')?.detail).toContain('4 أسابيع');

    const carbs = find('الكارب والأداء');
    expect(carbs?.value).toContain('+');
    expect(carbs?.detail).toContain('يرتفع');
    expect(carbs?.detail).toContain('حصة');
  });

  test('without the data, the lines are simply absent', async () => {
    const empty = createTestDb();
    await runMigrations(empty, [healthModule, patternsModule, lifts]);
    setActiveModules([healthModule, patternsModule]);
    const report = await generateReport(empty, '2026-10', '2026-11-02');
    const labels = report.sections.flatMap((s) => s.items).map((i) => i.label);
    expect(labels).not.toContain('كفاءة الفائض');
    expect(labels).not.toContain('انتظام النوم');
    expect(labels).not.toContain('الكارب والأداء');
    empty.close();
  });
});
