import { cityFor } from '../cities';
import { clock, type PrayerPlace, prayerTimes } from '../prayer-times';
import { RAMADAN, ramadanNight } from '../ramadan';

/** A city on winter time, two hours from UTC. */
function placeOf(id: string): PrayerPlace {
  const city = cityFor(id);
  if (!city) throw new Error(`no city ${id}`);
  return { latitude: city.latitude, longitude: city.longitude, utcOffsetHours: 2, method: 'mwl', fajrOffsetMin: 0, maghribOffsetMin: 0 };
}
const beirut = placeOf('beirut');

describe('prayer times from the sun', () => {
  test('Beirut, sunset within a couple of minutes of the published times', () => {
    // Published sunsets: 16:33 on 21 Dec 2026, 17:14 on 8 Feb 2027, 19:52 on 21 Jun 2026 (summer time).
    expect(Math.abs(prayerTimes('2026-12-21', beirut).maghribMin - (16 * 60 + 33))).toBeLessThanOrEqual(2);
    expect(Math.abs(prayerTimes('2027-02-08', beirut).maghribMin - (17 * 60 + 14))).toBeLessThanOrEqual(2);
    expect(Math.abs(prayerTimes('2026-06-21', { ...beirut, utcOffsetHours: 3 }).maghribMin - (19 * 60 + 52))).toBeLessThanOrEqual(2);
  });

  test('Fajr at 18° comes well before sunrise; a steeper angle is earlier', () => {
    const at18 = prayerTimes('2027-02-08', beirut).fajrMin;
    expect(clock(at18)).toBe('05:05');
    expect(prayerTimes('2027-02-08', { ...beirut, method: 'egyptian' }).fajrMin).toBeLessThan(at18);
  });

  test('Sidon, down the coast from Beirut: Maghrib and Fajr plausible on the first fast, at midsummer and midwinter', () => {
    const sidon = placeOf('saida');
    const ramadan1 = prayerTimes('2027-02-08', sidon);
    // Published for that coast: Fajr about 05:00, Maghrib about 17:15.
    expect(ramadan1.fajrMin).toBeGreaterThanOrEqual(4 * 60 + 50);
    expect(ramadan1.fajrMin).toBeLessThanOrEqual(5 * 60 + 15);
    expect(ramadan1.maghribMin).toBeGreaterThanOrEqual(17 * 60 + 5);
    expect(ramadan1.maghribMin).toBeLessThanOrEqual(17 * 60 + 25);
    const summer = prayerTimes('2026-06-21', { ...sidon, utcOffsetHours: 3 });
    expect(Math.abs(summer.maghribMin - (19 * 60 + 52))).toBeLessThanOrEqual(3);
    expect(summer.fajrMin).toBeLessThan(4 * 60);
    // Forty kilometres from Beirut: within two minutes of it.
    expect(Math.abs(ramadan1.maghribMin - prayerTimes('2027-02-08', beirut).maghribMin)).toBeLessThanOrEqual(2);
    expect(Math.abs(prayerTimes('2026-12-21', sidon).maghribMin - (16 * 60 + 32))).toBeLessThanOrEqual(2);
  });

  test('offsets move the times by whole minutes', () => {
    const base = prayerTimes('2027-02-08', beirut);
    const moved = prayerTimes('2027-02-08', { ...beirut, fajrOffsetMin: 4, maghribOffsetMin: -3 });
    expect(moved.fajrMin - base.fajrMin).toBe(4);
    expect(moved.maghribMin - base.maghribMin).toBe(-3);
  });

  test('clock wraps past midnight', () => {
    expect(clock(1035)).toBe('17:15');
    expect(clock(1440 + 295)).toBe('04:55');
  });
});

describe('a night of Ramadan', () => {
  // Maghrib 17:15, next Fajr 05:04.
  const night = (over: Partial<Parameters<typeof ramadanNight>[0]> = {}) =>
    ramadanNight({ dayNumber: 3, lastDay: false, maghribMin: 1035, nextFajrMin: 304, targetKcal: 2600, proteinG: 130, waterMl: 3200, ...over });

  test('iftar at Maghrib, suhoor 45 minutes before Fajr, a meal halfway', () => {
    const n = night();
    expect(n.windowMin).toBe(1440 + 304 - 1035);
    expect(n.meals.map((m) => [m.kind, clock(m.atMin)])).toEqual([
      ['iftar', '17:15'],
      ['midnight', '22:45'],
      ['suhoor', '04:20'],
    ]);
  });

  test("the day's calories and protein split 40/25/35 by default, nothing lost", () => {
    const n = night();
    expect(n.meals.map((m) => m.kcal)).toEqual([1040, 650, 910]);
    expect(n.meals.map((m) => m.proteinG)).toEqual([52, 33, 46]);
    expect(n.meals.reduce((s, m) => s + (m.kcal ?? 0), 0)).toBe(2600);
    expect(RAMADAN.shares.iftar + RAMADAN.shares.midnight + RAMADAN.shares.suhoor).toBe(100);
  });

  test('shares as set; the suhoor keeps at least its protein, taken from the others', () => {
    expect(night({ shares: { iftar: 50, midnight: 30, suhoor: 20 } }).meals.map((m) => m.kcal)).toEqual([1300, 780, 520]);
    // 20% of 130 g is 26 g: raised to 35, the 9 g taken from the other two by their shares.
    const low = night({ shares: { iftar: 50, midnight: 30, suhoor: 20 } });
    expect(low.meals.map((m) => m.proteinG)).toEqual([59, 36, 35]);
    expect(low.meals.reduce((s, m) => s + (m.proteinG ?? 0), 0)).toBe(130);
    // No day's protein yet: the suhoor's floor still shows.
    expect(night({ proteinG: null }).meals.map((m) => m.proteinG)).toEqual([null, null, 35]);
  });

  test('water from the iftar to just before Fajr, in order, adding up to the day', () => {
    const n = night();
    expect(n.water.map((w) => w.kind)).toEqual(['iftar', 'afterIftar', 'evening', 'midnight', 'beforeSleep', 'suhoor', 'beforeFajr']);
    const times = n.water.map((w) => w.atMin);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(times.at(-1)).toBe(1440 + 304 - 10);
    const total = n.water.reduce((s, w) => s + (w.ml ?? 0), 0);
    expect(Math.abs(total - 3200)).toBeLessThanOrEqual(200);
  });

  test('the last night: no suhoor, its share to the other two', () => {
    const n = night({ lastDay: true });
    expect(n.meals.map((m) => m.kind)).toEqual(['iftar', 'midnight']);
    expect(n.meals.reduce((s, m) => s + (m.kcal ?? 0), 0)).toBe(2600);
    expect(n.water.some((w) => w.kind === 'suhoor')).toBe(false);
  });

  test('no target yet: times only', () => {
    const n = night({ targetKcal: null, proteinG: null, waterMl: null });
    expect(n.meals.every((m) => m.kcal === null)).toBe(true);
    expect(n.water.every((w) => w.ml === null)).toBe(true);
  });
});
