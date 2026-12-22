import { addDays, type IsoDate } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { AppModule, LiftSession } from '@/core/modules/types';
import { createTestDb } from '@/test-utils/node-db';

import { healthBrief } from '../brief';
import { healthMigrations } from '../migrations';
import { loadMuscleGuard, loadStrength } from '../muscle-guard-overview';
import { saveWeight } from '../repo/daily-log-repo';
import { startProgram } from '../repo/programs-repo';
import { saveUnreliableDay } from '../repo/unreliable-days-repo';
import { healthSettings } from '../settings';

const CUT = '2027-02-01';
const BENCH = 'Bench Press (Barbell)|الاثنين';
const SQUAT = 'Squat (Barbell)|الاثنين';
const program = (name: string, type: 'bulk' | 'cut', startDate: IsoDate) => ({
  name,
  type,
  startDate,
  startWeightKg: 78,
  rateMinPct: type === 'bulk' ? 0.25 : -1,
  rateMaxPct: type === 'bulk' ? 0.5 : -0.5,
  plannedWeeks: null,
  goalWeightKg: null,
  goalBfPct: null,
  notes: null,
});

/** Workouts as the gym module hands them over: bench every Monday from 4 January, and a squat that holds. */
const gym = (afterCut: number): AppModule => ({
  id: 'gym',
  title: 'gym',
  migrations: [],
  liftSessions: async (_db, from, to) => {
    const out: LiftSession[] = [];
    for (let d = '2027-01-04'; d <= to; d = addDays(d, 7)) {
      if (d < from) continue;
      out.push({ date: d, series: BENCH, label: 'Bench Press', e1rm: d >= CUT ? 100 * afterCut : 100, volumeKg: 2000, main: true });
      out.push({ date: d, series: SQUAT, label: 'Squat', e1rm: 130, volumeKg: 3000, main: true });
    }
    return out;
  },
});

describe('the strength guard', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    for (let d = '2026-12-01'; d <= '2027-03-20'; d = addDays(d, 1)) await saveWeight(db, d, d < '2027-01-15' ? 77 : 78);
    await startProgram(db, program('تضخيم', 'bulk', '2026-10-03'));
    await startProgram(db, program('قطع ناعم', 'cut', CUT));
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test('with nothing picked, the main lifts are followed together', async () => {
    setActiveModules([gym(0.94)]);
    const s = await loadStrength(db, '2027-03-08');
    expect(s.picked).toBe(false);
    expect(s.available).toEqual(expect.arrayContaining([{ series: BENCH, label: 'Bench Press' }, { series: SQUAT, label: 'Squat' }]));
    expect(s.guard?.lifts.map((l) => [l.label, l.pct])).toEqual(expect.arrayContaining([['Bench Press', -6], ['Squat', 0]]));
    expect(s.guard).toMatchObject({ pct: -3, level: 'holding' });
  });

  test('أ. the bench 6% down in the cut: the card warns and the brief says so', async () => {
    setActiveModules([gym(0.94)]);
    await healthSettings.save(db, 'trackedLifts', [BENCH]);
    const g = await loadMuscleGuard(db, '2027-03-08');
    expect(g).toMatchObject({ cutStart: CUT, pct: -6, level: 'warn' });
    expect(g?.lifts.map((l) => l.series)).toEqual([BENCH]);

    const line = (await healthBrief.load(db, '2027-03-08')).find((i) => i.id === 'health.muscleGuard');
    expect(line).toMatchObject({ tone: 'warning', section: 'gym.strength' });
    expect(line?.text).toBe('القوة انخفضت 6% منذ بداية المرحلة: فكّر في رفع السعرات أو استراحة من الحمية');
  });

  test('أ. the same drop on days marked short of sleep or sick: no alert, and it says why', async () => {
    setActiveModules([gym(0.94)]);
    await healthSettings.save(db, 'trackedLifts', [BENCH]);
    for (let d = CUT; d <= '2027-03-08'; d = addDays(d, 7)) await saveUnreliableDay(db, d, [d === CUT ? 'sick' : 'poorSleep']);
    const g = await loadMuscleGuard(db, '2027-03-08');
    expect(g?.level).toBe('noData');
    expect(g?.skipped).toHaveLength(6);
    expect((await healthBrief.load(db, '2027-03-08')).some((i) => i.id === 'health.muscleGuard')).toBe(false);

    // Bloating says nothing about strength: those days count.
    for (let d = CUT; d <= '2027-03-08'; d = addDays(d, 7)) await saveUnreliableDay(db, d, ['bloated']);
    expect((await loadMuscleGuard(db, '2027-03-08'))?.level).toBe('warn');
  });

  test('9% down: the stronger alert asks for 150-200 kcal', async () => {
    setActiveModules([gym(0.91)]);
    await healthSettings.save(db, 'trackedLifts', [BENCH]);
    expect((await loadMuscleGuard(db, '2027-03-08'))?.level).toBe('strong');
    const line = (await healthBrief.load(db, '2027-03-08')).find((i) => i.id === 'health.muscleGuard');
    expect(line).toMatchObject({ tone: 'danger', text: 'القوة انخفضت 9% منذ بداية المرحلة: ارفع السعرات 150–200 سعرة' });
  });

  test('picked by hand: the squat instead of the bench', async () => {
    setActiveModules([gym(0.9)]);
    await healthSettings.save(db, 'trackedLifts', [SQUAT]);
    const s = await loadStrength(db, '2027-03-08');
    expect(s).toMatchObject({ picked: true, tracked: [SQUAT] });
    expect(s.guard).toMatchObject({ pct: 0, level: 'holding' });
  });

  test('a picked lift not trained lately stays on the list, by the name it was picked with', async () => {
    setActiveModules([gym(0.9)]);
    await healthSettings.save(db, 'trackedLifts', ['Deadlift']);
    const s = await loadStrength(db, '2027-03-08');
    expect(s.available.at(-1)).toEqual({ series: 'Deadlift', label: 'Deadlift' });
    expect(s.guard).toMatchObject({ pct: null, level: 'noData' });
  });

  test('in the bulk: no alert, the chart of strength against weight instead', async () => {
    setActiveModules([gym(0.9)]);
    expect(await loadMuscleGuard(db, '2027-01-25')).toBeNull();
    const s = await loadStrength(db, '2027-01-25');
    expect(s.phase).toBe('bulk');
    expect(s.chart?.strength.map((p) => p.pct)).toEqual([0, 0, 0, 0]);
    expect(s.chart?.weight.length).toBeGreaterThan(10);
    expect((await healthBrief.load(db, '2027-01-25')).some((i) => i.id === 'health.muscleGuard')).toBe(false);
  });
});
