import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { AppModule } from '@/core/modules/types';
import { coreSettings } from '@/core/settings/core-settings';
import { createTestDb } from '@/test-utils/node-db';
import { loadSample } from '@/test-utils/sample-bulk';
import { gymModule } from '@/modules/gym';
import { HEADER } from '@/modules/gym/__tests__/fixture';
import { importHevy } from '@/modules/gym/hevy/import';
import { parseHevyCsv } from '@/modules/gym/hevy/parse-hevy';
import { healthModule } from '@/modules/health';

import { firstReviewDay, lastReviewDay, loadWeeklyReview, reviewBody, upcomingReviewDay, weeklyReviewReminder } from '../weekly';

/** Weeks here run from Sunday to Saturday. */
const SUNDAY = '2026-10-25';
const WEEK_START = 0;

/** The app's tables, ready, with the week starting on Sunday. */
async function open(db: ReturnType<typeof createTestDb>, modules: readonly AppModule[]): Promise<void> {
  setActiveModules(modules);
  await runMigrations(db, modules);
  await coreSettings.save(db, 'weekStartDay', WEEK_START);
}

describe('review days', () => {
  test('the last complete week ends on the latest Saturday', () => {
    expect(lastReviewDay(SUNDAY, WEEK_START)).toBe(SUNDAY);
    expect(lastReviewDay('2026-10-30', WEEK_START)).toBe(SUNDAY); // Friday
    expect(lastReviewDay('2026-10-31', WEEK_START)).toBe(SUNDAY); // Saturday: this week isn't over yet
  });

  test('numbers go out only when opened on the Saturday or Sunday before', () => {
    expect(upcomingReviewDay(SUNDAY, WEEK_START)).toBe(SUNDAY);
    expect(upcomingReviewDay('2026-10-24', WEEK_START)).toBe(SUNDAY); // Saturday
    expect(upcomingReviewDay('2026-10-23', WEEK_START)).toBeNull(); // Friday
    expect(upcomingReviewDay('2026-10-26', WEEK_START)).toBeNull(); // Monday
  });

  test('they follow the day the week starts on', () => {
    expect(lastReviewDay('2026-10-30', 6)).toBe('2026-10-24'); // Saturday weeks
    expect(lastReviewDay('2026-10-30', 1)).toBe('2026-10-26'); // Monday weeks
    expect(upcomingReviewDay('2026-10-25', 1)).toBe('2026-10-26');
  });

  test('the app’s first week has its review at the end of it', () => {
    const setUp = new Date(2026, 9, 28, 9).toISOString(); // Wednesday
    expect(firstReviewDay(setUp, '2026-10-28', WEEK_START)).toBe('2026-11-01');
    expect(firstReviewDay(setUp, '2026-10-31', WEEK_START)).toBe('2026-11-01');
    expect(firstReviewDay(setUp, '2026-11-01', WEEK_START)).toBeNull();
    expect(firstReviewDay(null, '2026-10-28', WEEK_START)).toBeNull();
  });
});

describe('weekly review', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(() => {
    db = createTestDb();
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  const fake = (id: string, order: number, seen: string[] = []): AppModule => ({
    id,
    title: id,
    migrations: [],
    weeklyReview: async (_db, from, to) => {
      seen.push(`${from}..${to}`);
      return [{ order, label: id, value: `${order}` }];
    },
  });

  test('every module adds its lines, in order, for the 7 days before Sunday', async () => {
    const seen: string[] = [];
    await open(db, [fake('b', 20, seen), fake('a', 10, seen)]);
    const review = await loadWeeklyReview(db, SUNDAY);
    expect(review).toMatchObject({ from: '2026-10-18', to: '2026-10-24' });
    expect(seen[0]).toBe('2026-10-18..2026-10-24');
    expect(review.items).toEqual([
      { label: 'a', value: '10' },
      { label: 'b', value: '20' },
    ]);
    expect(reviewBody(review)).toBe('a: 10\nb: 20');
  });

  test('the notification: real numbers as the week ends, plain text otherwise, always on its first day', async () => {
    await open(db, [fake('a', 10)]);
    const friday = await weeklyReviewReminder(db, '2026-10-23');
    expect(friday.schedule).toEqual({ kind: 'weekly' });
    expect(friday.fresh).toBeUndefined();

    const saturday = await weeklyReviewReminder(db, '2026-10-24');
    expect(saturday.fresh).toEqual({ body: 'a: 10', until: SUNDAY });
  });

  test('set up on the week’s first day: that evening says when the first review comes', async () => {
    await open(db, [fake('a', 10)]);
    await coreSettings.save(db, 'setupDoneAt', new Date(2026, 9, 25, 10).toISOString());
    expect((await weeklyReviewReminder(db, SUNDAY)).fresh).toEqual({ body: expect.stringContaining('الأحد 1 تشرين الثاني'), until: SUNDAY });
    // A week later it's a review like any other.
    expect((await weeklyReviewReminder(db, addDays(SUNDAY, 7))).fresh?.body).toBe('a: 10');
  });

  test('a module with nothing to say leaves the plain notification', async () => {
    await open(db, []);
    expect((await weeklyReviewReminder(db, SUNDAY)).fresh).toBeUndefined();
  });

  test('with the real modules: weight, training, recovery, efficiency, target', async () => {
    await open(db, [healthModule, gymModule]);
    await loadSample(db);
    // 5 weekly Tuesdays of one lift; the last, in the reviewed week, is a record.
    const rows = [0, 1, 2, 3, 4].map((w) => {
      const day = 20 - (4 - w) * 7;
      const stamp = day > 0 ? `${day} Oct 2026` : `${day + 30} Sep 2026`;
      return `"ثلاثاء","${stamp}, 18:30","${stamp}, 19:30","","Lat Pulldown (Cable)",,"",0,"normal",${70 + w * 2},10,,,`;
    });
    await importHevy(db, parseHevyCsv([HEADER, ...rows].join('\n') + '\n'), new Date('2026-10-24T21:00:00'));
    await db.run("UPDATE programs SET start_date = '2026-08-01'");
    await db.run(
      'INSERT INTO weekly_checkins (week_start, kcal_target, created_at) VALUES (?, ?, ?), (?, ?, ?)',
      ['2026-10-18', 2800, 'x', SUNDAY, 2860, 'x'],
    );
    for (let i = 0; i < 40; i++) {
      await db.run('INSERT INTO activity_day (date, sleep_min, resting_hr, synced_at) VALUES (?, ?, ?, ?)', [
        addDays('2026-10-24', -i),
        450,
        58,
        'x',
      ]);
    }

    const { items } = await loadWeeklyReview(db, SUNDAY);
    const byLabel = new Map(items.map((i) => [i.label, i]));
    expect(items[0]?.label).toBe('التقدم نحو الهدف');
    expect(items[0]?.detail).toContain('والمستهدف');
    expect(byLabel.get('متوسط الوزن')?.value).toContain('كغ');
    expect(byLabel.get('متوسط الوزن')?.detail).toContain('الأسبوع السابق');
    expect(byLabel.get('التمرين')?.value).toBe('حصة واحدة، رقم قياسي واحد');
    expect(byLabel.get('التمرين')?.detail).toBe('سحب علوي بالكيبل');
    expect(byLabel.get('متوسط التعافي')?.value).toBe('65');
    const target = byLabel.get('هدف الأسبوع القادم')?.value;
    expect(target).toContain('2,860');
    expect(target).toContain('+60');
  });

  test('food and steps come from what is already logged, each against the week before and its target', async () => {
    await open(db, [healthModule]);
    await db.run(
      'INSERT INTO weekly_checkins (week_start, kcal_target, target_notes, created_at) VALUES (?, ?, ?, ?), (?, ?, ?, ?)',
      [
        '2026-10-10',
        2800,
        '[]',
        'x',
        SUNDAY,
        2860,
        JSON.stringify([
          { kind: 'base', ratePct: 0.4, kcal: 300 },
          { kind: 'rate', actualPct: 0.1, kcal: 60 },
        ]),
        'x',
      ],
    );
    for (let i = 0; i < 14; i++) {
      const date = addDays('2026-10-24', -i);
      const thisWeek = i < 7;
      await db.run('INSERT INTO daily_log (date, weight_kg, kcal, protein_g, updated_at) VALUES (?, ?, ?, ?, ?)', [
        date,
        thisWeek ? 76 : 75.5,
        thisWeek ? 2820 : 2500,
        thisWeek ? 100 : 150,
        'x',
      ]);
      await db.run('INSERT INTO activity_day (date, steps, synced_at) VALUES (?, ?, ?)', [date, thisWeek ? 9000 : 7000, 'x']);
    }

    const review = await loadWeeklyReview(db, SUNDAY);
    const byLabel = new Map(review.items.map((i) => [i.label, i]));

    expect(byLabel.get('متوسط الوزن')?.value).toContain('76.0');
    expect(byLabel.get('متوسط السعرات')).toMatchObject({ value: '2,820 سعرة', tone: 'success' });
    expect(byLabel.get('متوسط السعرات')?.detail).toContain('المستهدف 2,800 سعرة');
    expect(byLabel.get('متوسط السعرات')?.detail).toContain('الأسبوع السابق 2,500 سعرة');
    expect(byLabel.get('متوسط السعرات')?.detail).toContain('7 من 7 أيام');
    // 100 g is under 1.6 g/kg at 76 kg.
    expect(byLabel.get('متوسط البروتين')).toMatchObject({ value: '100 غ', tone: 'warning' });
    expect(byLabel.get('متوسط البروتين')?.detail).toContain('الأسبوع السابق 150 غ');
    expect(byLabel.get('متوسط الخطوات')).toMatchObject({ value: '9,000', detail: 'الأسبوع السابق 7,000' });

    // Why the target moved, without how it's built.
    const target = byLabel.get('هدف الأسبوع القادم');
    expect(target?.value).toContain('+60');
    expect(target?.detail).toContain('فعُدّل الهدف');
    expect(target?.detail).not.toContain('الأساس');

    // The notification keeps only the few lines it has room for.
    const body = reviewBody(review);
    expect(body).toContain('هدف الأسبوع القادم');
    expect(body).toContain('متوسط الوزن');
    expect(body).not.toContain('متوسط السعرات');
    expect(body).not.toContain('متوسط الخطوات');
  });

  test('a week with an unchanged target says so', async () => {
    await open(db, [healthModule]);
    await db.run('INSERT INTO weekly_checkins (week_start, kcal_target, created_at) VALUES (?, ?, ?)', ['2026-10-10', 2800, 'x']);
    const { items } = await loadWeeklyReview(db, SUNDAY);
    expect(items.find((i) => i.label === 'هدف الأسبوع القادم')?.value).toContain('بلا تعديل');
  });

  test('training after the last import is unknown, and the line says so', async () => {
    await open(db, [gymModule]);
    const row = `"ثلاثاء","20 Oct 2026, 18:30","20 Oct 2026, 19:30","","Lat Pulldown (Cable)",,"",0,"normal",70,10,,,`;
    await importHevy(db, parseHevyCsv([HEADER, row].join('\n') + '\n'), new Date('2026-10-21T12:00:00'));
    const { items } = await loadWeeklyReview(db, SUNDAY);
    expect(items[0]?.value).toBe('حصة واحدة، لا أرقام قياسية (حتى 20 تشرين الأول)');
    // One session of history isn't a record.
    expect(items[0]?.tone).toBe('neutral');
  });
});
