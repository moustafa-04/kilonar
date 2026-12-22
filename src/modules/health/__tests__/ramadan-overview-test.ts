import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import { setFeature } from '@/core/settings/core-settings';
import { createTestDb } from '@/test-utils/node-db';

import { healthBrief } from '../brief';
import { healthMigrations } from '../migrations';
import { loadRamadan, ramadanGymReminder, ramadanWaterReminders } from '../ramadan-overview';
import { healthReminders } from '../reminders';
import { saveWeight } from '../repo/daily-log-repo';
import { addRamadanWater } from '../repo/ramadan-water-repo';
import { healthSettings } from '../settings';

/** Local time on a day: Ramadan 1448 runs 8 February to 8 March 2027 (Umm al-Qura). */
const at = (date: string, hour: number, minute = 0) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, hour, minute);
};

describe('Ramadan mode', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
    await setFeature(db, 'ramadan', true);
    await saveWeight(db, '2027-01-30', 76);
    await db.run("INSERT INTO weekly_checkins (week_start, created_at, kcal_target) VALUES ('2027-01-30', 'x', 2600)");
  });
  afterEach(() => db.close());

  test('quiet until a week before, then a heads-up', async () => {
    expect(await loadRamadan(db, at('2027-01-25', 12))).toBeNull();
    expect((await loadRamadan(db, at('2027-02-03', 12)))?.status).toEqual({ kind: 'before', daysUntil: 5, start: '2027-02-08' });
  });

  test('the eve: only the first suhoor, until Fajr of the first fast', async () => {
    expect((await loadRamadan(db, at('2027-02-07', 20)))?.status.kind).toBe('eve');
    // Three in the morning is still the eve's night.
    expect((await loadRamadan(db, at('2027-02-08', 3)))?.status.kind).toBe('eve');
  });

  test("a fasting day: the night ahead with the day's calories split over three meals", async () => {
    const o = await loadRamadan(db, at('2027-02-08', 12));
    expect(o?.status.kind).toBe('on');
    if (o?.status.kind !== 'on') return;
    expect(o.status.nightOf).toBe('2027-02-08');
    expect(o.status.night.dayNumber).toBe(1);
    expect(o.status.night.meals.map((m) => m.kind)).toEqual(['iftar', 'midnight', 'suhoor']);
    expect(o.status.night.meals.reduce((s, m) => s + (m.kcal ?? 0), 0)).toBe(2600);
    // 1.6 g per kg of 76 kg.
    expect(o.status.night.meals.reduce((s, m) => s + (m.proteinG ?? 0), 0)).toBeCloseTo(122, -1);
    expect(o.status.night.water.every((w) => w.ml !== null)).toBe(true);
  });

  test("before Fajr the night still belongs to yesterday's fast", async () => {
    const o = await loadRamadan(db, at('2027-02-09', 3));
    expect(o?.status.kind === 'on' && o.status.nightOf).toBe('2027-02-08');
  });

  test('the last night has no suhoor; Eid has no Ramadan card', async () => {
    const last = await loadRamadan(db, at('2027-03-08', 20));
    expect(last?.status.kind === 'on' && last.status.night.meals.map((m) => m.kind)).toEqual(['iftar', 'midnight']);
    expect(await loadRamadan(db, at('2027-03-09', 12))).toBeNull();
  });

  test('dates moved by a day for the local sighting', async () => {
    await healthSettings.save(db, 'ramadanDates', { start: '2027-02-09', end: '2027-03-09' });
    expect((await loadRamadan(db, at('2027-02-08', 12)))?.status.kind).toBe('eve');
    expect((await loadRamadan(db, at('2027-02-09', 12)))?.status.kind).toBe('on');
  });

  test('a training night has its gym time and reminder, and neither with the gym turned off', async () => {
    setActiveModules([
      {
        id: 'gym',
        title: 'gym',
        migrations: [],
        plannedWorkout: async () => ({ trainingDay: true, focus: 'push', title: 'الاثنين', startMin: 1130, minutes: 60, done: false }),
      },
    ]);
    const gymMin = async () => {
      const status = (await loadRamadan(db, at('2027-02-10', 12)))?.status;
      return status?.kind === 'on' ? status.gymMin : undefined;
    };
    expect(await gymMin()).toEqual(expect.any(Number));
    expect(await ramadanGymReminder(db, at('2027-02-10', 12))).toMatchObject({ date: '2027-02-10' });

    await setFeature(db, 'gym', false);
    expect(await gymMin()).toBeNull();
    expect(await ramadanGymReminder(db, at('2027-02-10', 12))).toBeNull();
    setActiveModules([]);
  });

  test('the feature turned off: nothing of it anywhere', async () => {
    await setFeature(db, 'ramadan', false);
    expect(await loadRamadan(db, at('2027-02-10', 12))).toBeNull();
    expect(await ramadanWaterReminders(db, at('2027-02-10', 20))).toEqual([]);
    expect((await healthReminders(db, '2027-02-10')).some((d) => d.id.startsWith('health.ramadan'))).toBe(false);
    expect((await healthBrief.load(db, '2027-02-10')).some((i) => i.id === 'health.ramadan')).toBe(false);
  });

  test("the times are the chosen city's; without one, the largest on the phone's clock", async () => {
    // The tests run on Beirut's time.
    expect((await loadRamadan(db, at('2027-02-10', 12)))?.city?.id).toBe('beirut');
    await healthSettings.save(db, 'prayerCity', 'saida');
    expect((await loadRamadan(db, at('2027-02-10', 12)))?.city?.id).toBe('saida');
  });

  test('on by hand: a fast outside Ramadan, no day number, no Eid', async () => {
    await healthSettings.save(db, 'ramadanMode', 'on');
    const o = await loadRamadan(db, at('2027-01-10', 12));
    expect(o?.status.kind === 'on' && [o.status.night.dayNumber, o.status.night.meals.length]).toEqual([null, 3]);
    await healthSettings.save(db, 'ramadanMode', 'off');
    expect(await loadRamadan(db, at('2027-02-10', 12))).toBeNull();
  });

  test('the water counted by the glass against 2.5 litres, per night', async () => {
    await addRamadanWater(db, '2027-02-10', 250);
    await addRamadanWater(db, '2027-02-10', 250);
    const o = await loadRamadan(db, at('2027-02-10', 22));
    expect(o?.status.kind === 'on' && [o.status.drunkMl, o.status.waterTargetMl]).toEqual([500, 2500]);
    // After midnight it is still the same night.
    const late = await loadRamadan(db, at('2027-02-11', 2));
    expect(late?.status.kind === 'on' && late.status.drunkMl).toBe(500);
    expect(await addRamadanWater(db, '2027-02-10', -1000)).toBe(0);
  });

  test('water reminders between iftar and suhoor: tonight if still ahead, else tomorrow night', async () => {
    const reminders = await ramadanWaterReminders(db, at('2027-02-10', 20));
    expect(reminders.map((r) => [r.kind, r.date])).toEqual([
      ['afterIftar', '2027-02-11'],
      ['evening', '2027-02-11'],
      ['midnight', '2027-02-10'],
      ['beforeSleep', '2027-02-10'],
    ]);
    expect(reminders.every((r) => r.ml !== null && r.ml > 0)).toBe(true);
    expect(await ramadanWaterReminders(db, at('2027-01-10', 20))).toEqual([]);
  });

  test("the module's reminders and the brief carry Ramadan", async () => {
    const defs = await healthReminders(db, '2027-02-10');
    expect(defs.filter((d) => d.id.startsWith('health.ramadanWater.'))).toHaveLength(4);
    expect(defs.find((d) => d.id === 'health.ramadanWater.midnight')).toMatchObject({ schedule: { kind: 'once' }, route: '/food?section=day' });

    const line = (await healthBrief.load(db, '2027-02-10')).find((i) => i.id === 'health.ramadan');
    expect(line?.text).toMatch(/^رمضان [23]: الإفطار \d\d:\d\d، السحور قبل \d\d:\d\d، [\d.]+ لتر ماء بينهما$/);
    expect((await healthBrief.load(db, '2026-12-09')).some((i) => i.id === 'health.ramadan')).toBe(false);
  });
});
