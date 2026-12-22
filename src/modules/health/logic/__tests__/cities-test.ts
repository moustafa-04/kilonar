import { inEnglish } from '@/test-utils/in-english';

import { ALL_CITIES, cityFor, cityOfPhone, findCities } from '../cities';
import { prayerTimes } from '../prayer-times';

const names = (cities: readonly { name: string }[]) => cities.map((c) => c.name);

describe('the cities with fasting times', () => {
  test('every id is its own, and every place is on the map', () => {
    expect(new Set(ALL_CITIES.map((c) => c.id)).size).toBe(ALL_CITIES.length);
    for (const c of ALL_CITIES) {
      expect(Math.abs(c.latitude)).toBeLessThanOrEqual(66);
      expect(Math.abs(c.longitude)).toBeLessThanOrEqual(180);
      expect(c.name.trim()).not.toBe('');
    }
  });

  test('the Arab countries are all there', () => {
    const countries = new Set(ALL_CITIES.map((c) => c.country));
    for (const country of [
      'لبنان', 'سوريا', 'فلسطين', 'الأردن', 'العراق', 'السعودية', 'الكويت', 'البحرين', 'قطر', 'الإمارات', 'عُمان',
      'اليمن', 'مصر', 'السودان', 'ليبيا', 'تونس', 'الجزائر', 'المغرب', 'موريتانيا', 'الصومال', 'جيبوتي', 'جزر القمر',
    ]) expect(countries).toContain(country);
  });

  test("the phone's clock picks the largest city on it, its country when the clock says nothing", () => {
    expect(cityOfPhone('Asia/Riyadh', 'SA')?.id).toBe('riyadh');
    expect(cityOfPhone('Africa/Cairo', null)?.id).toBe('cairo');
    // The name older phones still give Istanbul's clock.
    expect(cityOfPhone('Asia/Istanbul', null)).toEqual(cityOfPhone('Europe/Istanbul', null));
    expect(cityOfPhone('Etc/UTC', 'LB')?.id).toBe('beirut');
    expect(cityOfPhone(null, null)).toBeNull();
    expect(cityOfPhone('Antarctica/Troll', 'AQ')).toBeNull();
  });

  test('a picked city wins; one this version does not know falls back to the phone', () => {
    expect(cityFor('saida')?.name).toBe('صيدا');
    expect(cityFor('atlantis')?.id).toBe('beirut');
    expect(cityFor(null)?.id).toBe('beirut');
  });

  test('found by name or country in either language, whatever the hamzas and the case', () => {
    expect(names(findCities('الاسكندرية'))).toContain('الإسكندرية');
    expect(names(findCities('alexandria'))).toContain('الإسكندرية');
    expect(findCities('Morocco').length).toBeGreaterThan(3);
    expect(findCities('zzz')).toEqual([]);
    // Nothing typed: the phone's own country.
    expect(new Set(findCities('').map((c) => c.country))).toEqual(new Set(['لبنان']));
  });

  test('in English, the names are English', () => {
    const english = inEnglish(() => require('../cities') as typeof import('../cities'));
    expect(english.cityFor('saida')).toMatchObject({ name: 'Sidon', country: 'Lebanon' });
    expect(english.ALL_CITIES.every((c) => !/[\u0600-\u06ff]/.test(c.name + c.country))).toBe(true);
    expect(names(english.findCities('القاهرة'))).toContain('Cairo');
  });

  test('every city gets a night: Fajr in the morning, Maghrib in the evening, in winter and in summer', () => {
    for (const c of ALL_CITIES) {
      for (const date of ['2026-12-21', '2027-03-20']) {
        // The city's own hours, near enough: 15 degrees of longitude each.
        const place = { ...c, utcOffsetHours: Math.round(c.longitude / 15), fajrOffsetMin: 0, maghribOffsetMin: 0 };
        const { fajrMin, maghribMin } = prayerTimes(date, place);
        expect([c.id, fajrMin > 2 * 60 && fajrMin < 8 * 60, maghribMin > 14.5 * 60 && maghribMin < 21.5 * 60]).toEqual([c.id, true, true]);
      }
    }
  });
});
