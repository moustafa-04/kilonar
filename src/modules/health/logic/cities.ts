import { language, region, timeZone } from '@/core/i18n/language';
import { searchByText } from '@/core/i18n/search';

import type { PrayerMethod } from './prayer-times';

/** Saved in the settings and the backup: an id never changes. */
export type CityId = string;

interface CityRow {
  id: CityId;
  en: string;
  ar: string;
  at: readonly [latitude: number, longitude: number];
}

interface Country {
  code: string;
  en: string;
  ar: string;
  /** How Fajr and Maghrib are usually worked out there. */
  method: PrayerMethod;
  /** Cities by the time zone their clocks are on, the largest first. */
  zones: Readonly<Record<string, readonly CityRow[]>>;
}

const city = (id: CityId, en: string, ar: string, latitude: number, longitude: number): CityRow => ({ id, en, ar, at: [latitude, longitude] });

/** Cities whose times can be shown. To two decimals: within a kilometre, a few seconds of sun. */
const COUNTRIES: readonly Country[] = [
  {
    code: 'LB',
    en: 'Lebanon',
    ar: 'لبنان',
    method: 'mwl',
    zones: {
      'Asia/Beirut': [
        city('beirut', 'Beirut', 'بيروت', 33.89, 35.5),
        city('tripoli', 'Tripoli', 'طرابلس', 34.44, 35.85),
        city('saida', 'Sidon', 'صيدا', 33.56, 35.37),
        city('tyre', 'Tyre', 'صور', 33.27, 35.2),
        city('nabatieh', 'Nabatieh', 'النبطية', 33.38, 35.48),
        city('zahle', 'Zahle', 'زحلة', 33.85, 35.9),
        city('baalbek', 'Baalbek', 'بعلبك', 34.0, 36.21),
        city('jounieh', 'Jounieh', 'جونية', 33.98, 35.62),
        city('jbeil', 'Byblos', 'جبيل', 34.12, 35.65),
        city('halba', 'Halba, Akkar', 'حلبا، عكار', 34.54, 36.08),
      ],
    },
  },
  {
    code: 'SY',
    en: 'Syria',
    ar: 'سوريا',
    method: 'mwl',
    zones: {
      'Asia/Damascus': [
        city('damascus', 'Damascus', 'دمشق', 33.51, 36.28),
        city('aleppo', 'Aleppo', 'حلب', 36.2, 37.13),
        city('homs', 'Homs', 'حمص', 34.73, 36.71),
        city('hama', 'Hama', 'حماة', 35.13, 36.75),
        city('latakia', 'Latakia', 'اللاذقية', 35.52, 35.79),
        city('tartus', 'Tartus', 'طرطوس', 34.89, 35.89),
        city('idlib', 'Idlib', 'إدلب', 35.93, 36.63),
        city('raqqa', 'Raqqa', 'الرقة', 35.95, 39.01),
        city('deirEzzor', 'Deir ez-Zor', 'دير الزور', 35.34, 40.14),
        city('hasakah', 'Al-Hasakah', 'الحسكة', 36.5, 40.75),
        city('daraa', 'Daraa', 'درعا', 32.62, 36.1),
        city('suwayda', 'As-Suwayda', 'السويداء', 32.71, 36.57),
      ],
    },
  },
  {
    code: 'PS',
    en: 'Palestine',
    ar: 'فلسطين',
    method: 'mwl',
    zones: {
      'Asia/Gaza': [city('gaza', 'Gaza', 'غزة', 31.5, 34.47), city('khanYunis', 'Khan Yunis', 'خان يونس', 31.35, 34.31)],
      'Asia/Hebron': [
        city('hebron', 'Hebron', 'الخليل', 31.53, 35.1),
        city('nablus', 'Nablus', 'نابلس', 32.22, 35.26),
        city('ramallah', 'Ramallah', 'رام الله', 31.9, 35.2),
        city('jenin', 'Jenin', 'جنين', 32.46, 35.3),
      ],
      'Asia/Jerusalem': [city('jerusalem', 'Jerusalem', 'القدس', 31.78, 35.23), city('nazareth', 'Nazareth', 'الناصرة', 32.7, 35.3)],
    },
  },
  {
    code: 'JO',
    en: 'Jordan',
    ar: 'الأردن',
    method: 'jordan',
    zones: {
      'Asia/Amman': [
        city('amman', 'Amman', 'عمّان', 31.95, 35.93),
        city('irbid', 'Irbid', 'إربد', 32.56, 35.85),
        city('zarqa', 'Zarqa', 'الزرقاء', 32.07, 36.09),
        city('aqaba', 'Aqaba', 'العقبة', 29.53, 35.01),
      ],
    },
  },
  {
    code: 'IQ',
    en: 'Iraq',
    ar: 'العراق',
    method: 'mwl',
    zones: {
      'Asia/Baghdad': [
        city('baghdad', 'Baghdad', 'بغداد', 33.31, 44.37),
        city('basra', 'Basra', 'البصرة', 30.51, 47.78),
        city('mosul', 'Mosul', 'الموصل', 36.34, 43.13),
        city('erbil', 'Erbil', 'أربيل', 36.19, 44.01),
        city('sulaymaniyah', 'Sulaymaniyah', 'السليمانية', 35.56, 45.43),
        city('kirkuk', 'Kirkuk', 'كركوك', 35.47, 44.39),
        city('najaf', 'Najaf', 'النجف', 32.0, 44.33),
        city('karbala', 'Karbala', 'كربلاء', 32.62, 44.02),
      ],
    },
  },
  {
    code: 'SA',
    en: 'Saudi Arabia',
    ar: 'السعودية',
    method: 'ummAlQura',
    zones: {
      'Asia/Riyadh': [
        city('riyadh', 'Riyadh', 'الرياض', 24.71, 46.68),
        city('jeddah', 'Jeddah', 'جدة', 21.49, 39.19),
        city('makkah', 'Makkah', 'مكة المكرمة', 21.39, 39.86),
        city('madinah', 'Madinah', 'المدينة المنورة', 24.47, 39.61),
        city('dammam', 'Dammam', 'الدمام', 26.43, 50.1),
        city('taif', 'Taif', 'الطائف', 21.27, 40.42),
        city('tabuk', 'Tabuk', 'تبوك', 28.38, 36.57),
        city('buraidah', 'Buraidah', 'بريدة', 26.33, 43.97),
        city('hail', 'Hail', 'حائل', 27.52, 41.69),
        city('abha', 'Abha', 'أبها', 18.22, 42.51),
        city('jazan', 'Jazan', 'جازان', 16.89, 42.55),
        city('najran', 'Najran', 'نجران', 17.49, 44.13),
      ],
    },
  },
  {
    code: 'AE',
    en: 'United Arab Emirates',
    ar: 'الإمارات',
    method: 'dubai',
    zones: {
      'Asia/Dubai': [
        city('dubai', 'Dubai', 'دبي', 25.2, 55.27),
        city('abuDhabi', 'Abu Dhabi', 'أبوظبي', 24.45, 54.38),
        city('sharjah', 'Sharjah', 'الشارقة', 25.35, 55.42),
        city('alAin', 'Al Ain', 'العين', 24.21, 55.74),
        city('rasAlKhaimah', 'Ras Al Khaimah', 'رأس الخيمة', 25.79, 55.94),
        city('fujairah', 'Fujairah', 'الفجيرة', 25.13, 56.33),
      ],
    },
  },
  { code: 'KW', en: 'Kuwait', ar: 'الكويت', method: 'mwl', zones: { 'Asia/Kuwait': [city('kuwait', 'Kuwait City', 'مدينة الكويت', 29.38, 47.98)] } },
  { code: 'QA', en: 'Qatar', ar: 'قطر', method: 'mwl', zones: { 'Asia/Qatar': [city('doha', 'Doha', 'الدوحة', 25.29, 51.53)] } },
  { code: 'BH', en: 'Bahrain', ar: 'البحرين', method: 'ummAlQura', zones: { 'Asia/Bahrain': [city('manama', 'Manama', 'المنامة', 26.23, 50.59)] } },
  {
    code: 'OM',
    en: 'Oman',
    ar: 'عُمان',
    method: 'mwl',
    zones: {
      'Asia/Muscat': [
        city('muscat', 'Muscat', 'مسقط', 23.59, 58.38),
        city('salalah', 'Salalah', 'صلالة', 17.02, 54.09),
        city('sohar', 'Sohar', 'صحار', 24.35, 56.71),
        city('nizwa', 'Nizwa', 'نزوى', 22.93, 57.53),
      ],
    },
  },
  {
    code: 'YE',
    en: 'Yemen',
    ar: 'اليمن',
    method: 'ummAlQura',
    zones: {
      'Asia/Aden': [
        city('sanaa', 'Sanaa', 'صنعاء', 15.37, 44.19),
        city('aden', 'Aden', 'عدن', 12.79, 45.02),
        city('taiz', 'Taiz', 'تعز', 13.58, 44.02),
        city('hodeidah', 'Hodeidah', 'الحديدة', 14.8, 42.95),
        city('mukalla', 'Mukalla', 'المكلا', 14.54, 49.12),
      ],
    },
  },
  {
    code: 'EG',
    en: 'Egypt',
    ar: 'مصر',
    method: 'egyptian',
    zones: {
      'Africa/Cairo': [
        city('cairo', 'Cairo', 'القاهرة', 30.04, 31.24),
        city('alexandria', 'Alexandria', 'الإسكندرية', 31.2, 29.92),
        city('giza', 'Giza', 'الجيزة', 30.01, 31.21),
        city('mansoura', 'Mansoura', 'المنصورة', 31.04, 31.38),
        city('tanta', 'Tanta', 'طنطا', 30.79, 31.0),
        city('portSaid', 'Port Said', 'بورسعيد', 31.26, 32.3),
        city('suez', 'Suez', 'السويس', 29.97, 32.53),
        city('asyut', 'Asyut', 'أسيوط', 27.18, 31.18),
        city('hurghada', 'Hurghada', 'الغردقة', 27.26, 33.81),
        city('luxor', 'Luxor', 'الأقصر', 25.69, 32.64),
        city('aswan', 'Aswan', 'أسوان', 24.09, 32.9),
      ],
    },
  },
  {
    code: 'SD',
    en: 'Sudan',
    ar: 'السودان',
    method: 'egyptian',
    zones: {
      'Africa/Khartoum': [
        city('khartoum', 'Khartoum', 'الخرطوم', 15.5, 32.56),
        city('omdurman', 'Omdurman', 'أم درمان', 15.64, 32.48),
        city('portSudan', 'Port Sudan', 'بورتسودان', 19.62, 37.22),
      ],
    },
  },
  {
    code: 'LY',
    en: 'Libya',
    ar: 'ليبيا',
    method: 'mwl',
    zones: {
      'Africa/Tripoli': [
        city('tripoliLibya', 'Tripoli', 'طرابلس', 32.89, 13.19),
        city('benghazi', 'Benghazi', 'بنغازي', 32.12, 20.07),
        city('misrata', 'Misrata', 'مصراتة', 32.38, 15.09),
        city('sabha', 'Sabha', 'سبها', 27.04, 14.43),
      ],
    },
  },
  {
    code: 'TN',
    en: 'Tunisia',
    ar: 'تونس',
    method: 'mwl',
    zones: {
      'Africa/Tunis': [
        city('tunis', 'Tunis', 'تونس العاصمة', 36.81, 10.18),
        city('sfax', 'Sfax', 'صفاقس', 34.74, 10.76),
        city('sousse', 'Sousse', 'سوسة', 35.83, 10.64),
        city('kairouan', 'Kairouan', 'القيروان', 35.68, 10.1),
        city('gabes', 'Gabes', 'قابس', 33.88, 10.1),
      ],
    },
  },
  {
    code: 'DZ',
    en: 'Algeria',
    ar: 'الجزائر',
    method: 'mwl',
    zones: {
      'Africa/Algiers': [
        city('algiers', 'Algiers', 'الجزائر العاصمة', 36.75, 3.06),
        city('oran', 'Oran', 'وهران', 35.7, -0.63),
        city('constantine', 'Constantine', 'قسنطينة', 36.37, 6.61),
        city('annaba', 'Annaba', 'عنابة', 36.9, 7.77),
        city('setif', 'Setif', 'سطيف', 36.19, 5.41),
        city('tlemcen', 'Tlemcen', 'تلمسان', 34.88, -1.32),
        city('ouargla', 'Ouargla', 'ورقلة', 31.95, 5.32),
      ],
    },
  },
  {
    code: 'MA',
    en: 'Morocco',
    ar: 'المغرب',
    method: 'morocco',
    zones: {
      'Africa/Casablanca': [
        city('casablanca', 'Casablanca', 'الدار البيضاء', 33.57, -7.59),
        city('rabat', 'Rabat', 'الرباط', 34.02, -6.84),
        city('fes', 'Fes', 'فاس', 34.03, -5.0),
        city('marrakesh', 'Marrakesh', 'مراكش', 31.63, -8.0),
        city('tangier', 'Tangier', 'طنجة', 35.77, -5.8),
        city('meknes', 'Meknes', 'مكناس', 33.89, -5.55),
        city('oujda', 'Oujda', 'وجدة', 34.68, -1.91),
        city('agadir', 'Agadir', 'أكادير', 30.42, -9.6),
      ],
    },
  },
  {
    code: 'MR',
    en: 'Mauritania',
    ar: 'موريتانيا',
    method: 'mwl',
    zones: { 'Africa/Nouakchott': [city('nouakchott', 'Nouakchott', 'نواكشوط', 18.08, -15.98), city('nouadhibou', 'Nouadhibou', 'نواذيبو', 20.94, -17.04)] },
  },
  {
    code: 'SO',
    en: 'Somalia',
    ar: 'الصومال',
    method: 'mwl',
    zones: { 'Africa/Mogadishu': [city('mogadishu', 'Mogadishu', 'مقديشو', 2.05, 45.32), city('hargeisa', 'Hargeisa', 'هرجيسا', 9.56, 44.06)] },
  },
  { code: 'DJ', en: 'Djibouti', ar: 'جيبوتي', method: 'mwl', zones: { 'Africa/Djibouti': [city('djibouti', 'Djibouti', 'مدينة جيبوتي', 11.59, 43.15)] } },
  { code: 'KM', en: 'Comoros', ar: 'جزر القمر', method: 'mwl', zones: { 'Indian/Comoro': [city('moroni', 'Moroni', 'موروني', -11.7, 43.26)] } },
  {
    code: 'TR',
    en: 'Türkiye',
    ar: 'تركيا',
    method: 'turkey',
    zones: {
      'Europe/Istanbul': [
        city('istanbul', 'Istanbul', 'إسطنبول', 41.01, 28.98),
        city('ankara', 'Ankara', 'أنقرة', 39.93, 32.86),
        city('izmir', 'Izmir', 'إزمير', 38.42, 27.14),
        city('bursa', 'Bursa', 'بورصة', 40.19, 29.06),
        city('antalya', 'Antalya', 'أنطاليا', 36.9, 30.7),
        city('konya', 'Konya', 'قونية', 37.87, 32.48),
        city('adana', 'Adana', 'أضنة', 37.0, 35.32),
        city('mersin', 'Mersin', 'مرسين', 36.81, 34.64),
        city('gaziantep', 'Gaziantep', 'غازي عنتاب', 37.07, 37.38),
        city('sanliurfa', 'Şanlıurfa', 'شانلي أورفا', 37.16, 38.79),
        city('antakya', 'Antakya', 'أنطاكيا', 36.2, 36.16),
      ],
    },
  },
  {
    code: 'CY',
    en: 'Cyprus',
    ar: 'قبرص',
    method: 'mwl',
    zones: { 'Asia/Nicosia': [city('nicosia', 'Nicosia', 'نيقوسيا', 35.19, 33.38), city('limassol', 'Limassol', 'ليماسول', 34.71, 33.02)] },
  },
  {
    code: 'IR',
    en: 'Iran',
    ar: 'إيران',
    method: 'jafari',
    zones: { 'Asia/Tehran': [city('tehran', 'Tehran', 'طهران', 35.69, 51.39), city('mashhad', 'Mashhad', 'مشهد', 36.3, 59.61), city('ahvaz', 'Ahvaz', 'الأهواز', 31.32, 48.67)] },
  },
  {
    code: 'DE',
    en: 'Germany',
    ar: 'ألمانيا',
    method: 'mwl',
    zones: {
      'Europe/Berlin': [
        city('berlin', 'Berlin', 'برلين', 52.52, 13.41),
        city('hamburg', 'Hamburg', 'هامبورغ', 53.55, 9.99),
        city('munich', 'Munich', 'ميونخ', 48.14, 11.58),
        city('cologne', 'Cologne', 'كولونيا', 50.94, 6.96),
        city('frankfurt', 'Frankfurt', 'فرانكفورت', 50.11, 8.68),
        city('stuttgart', 'Stuttgart', 'شتوتغارت', 48.78, 9.18),
        city('dusseldorf', 'Düsseldorf', 'دوسلدورف', 51.23, 6.78),
        city('essen', 'Essen', 'إيسن', 51.46, 7.01),
        city('leipzig', 'Leipzig', 'لايبزيغ', 51.34, 12.37),
      ],
    },
  },
  {
    code: 'FR',
    en: 'France',
    ar: 'فرنسا',
    method: 'france',
    zones: {
      'Europe/Paris': [
        city('paris', 'Paris', 'باريس', 48.86, 2.35),
        city('marseille', 'Marseille', 'مرسيليا', 43.3, 5.37),
        city('lyon', 'Lyon', 'ليون', 45.76, 4.84),
        city('toulouse', 'Toulouse', 'تولوز', 43.6, 1.44),
        city('nice', 'Nice', 'نيس', 43.7, 7.27),
        city('lille', 'Lille', 'ليل', 50.63, 3.06),
        city('strasbourg', 'Strasbourg', 'ستراسبورغ', 48.57, 7.75),
      ],
    },
  },
  {
    code: 'GB',
    en: 'United Kingdom',
    ar: 'بريطانيا',
    method: 'mwl',
    zones: {
      'Europe/London': [
        city('london', 'London', 'لندن', 51.51, -0.13),
        city('birmingham', 'Birmingham', 'برمنغهام', 52.49, -1.89),
        city('manchester', 'Manchester', 'مانشستر', 53.48, -2.24),
        city('leeds', 'Leeds', 'ليدز', 53.8, -1.55),
        city('glasgow', 'Glasgow', 'غلاسكو', 55.86, -4.25),
      ],
    },
  },
  {
    code: 'NL',
    en: 'Netherlands',
    ar: 'هولندا',
    method: 'mwl',
    zones: {
      'Europe/Amsterdam': [
        city('amsterdam', 'Amsterdam', 'أمستردام', 52.37, 4.9),
        city('rotterdam', 'Rotterdam', 'روتردام', 51.92, 4.48),
        city('theHague', 'The Hague', 'لاهاي', 52.08, 4.3),
      ],
    },
  },
  {
    code: 'BE',
    en: 'Belgium',
    ar: 'بلجيكا',
    method: 'mwl',
    zones: { 'Europe/Brussels': [city('brussels', 'Brussels', 'بروكسل', 50.85, 4.35), city('antwerp', 'Antwerp', 'أنتويرب', 51.22, 4.4)] },
  },
  {
    code: 'SE',
    en: 'Sweden',
    ar: 'السويد',
    method: 'mwl',
    zones: {
      'Europe/Stockholm': [
        city('stockholm', 'Stockholm', 'ستوكهولم', 59.33, 18.07),
        city('gothenburg', 'Gothenburg', 'غوتنبرغ', 57.71, 11.97),
        city('malmo', 'Malmö', 'مالمو', 55.61, 13.0),
      ],
    },
  },
  { code: 'DK', en: 'Denmark', ar: 'الدنمارك', method: 'mwl', zones: { 'Europe/Copenhagen': [city('copenhagen', 'Copenhagen', 'كوبنهاغن', 55.68, 12.57)] } },
  { code: 'NO', en: 'Norway', ar: 'النرويج', method: 'mwl', zones: { 'Europe/Oslo': [city('oslo', 'Oslo', 'أوسلو', 59.91, 10.75)] } },
  { code: 'FI', en: 'Finland', ar: 'فنلندا', method: 'mwl', zones: { 'Europe/Helsinki': [city('helsinki', 'Helsinki', 'هلسنكي', 60.17, 24.94)] } },
  { code: 'AT', en: 'Austria', ar: 'النمسا', method: 'mwl', zones: { 'Europe/Vienna': [city('vienna', 'Vienna', 'فيينا', 48.21, 16.37)] } },
  {
    code: 'CH',
    en: 'Switzerland',
    ar: 'سويسرا',
    method: 'mwl',
    zones: { 'Europe/Zurich': [city('zurich', 'Zurich', 'زيورخ', 47.37, 8.54), city('geneva', 'Geneva', 'جنيف', 46.2, 6.14)] },
  },
  {
    code: 'IT',
    en: 'Italy',
    ar: 'إيطاليا',
    method: 'mwl',
    zones: { 'Europe/Rome': [city('rome', 'Rome', 'روما', 41.9, 12.5), city('milan', 'Milan', 'ميلانو', 45.46, 9.19)] },
  },
  {
    code: 'ES',
    en: 'Spain',
    ar: 'إسبانيا',
    method: 'mwl',
    zones: { 'Europe/Madrid': [city('madrid', 'Madrid', 'مدريد', 40.42, -3.7), city('barcelona', 'Barcelona', 'برشلونة', 41.39, 2.17)] },
  },
  { code: 'PT', en: 'Portugal', ar: 'البرتغال', method: 'mwl', zones: { 'Europe/Lisbon': [city('lisbon', 'Lisbon', 'لشبونة', 38.72, -9.14)] } },
  { code: 'GR', en: 'Greece', ar: 'اليونان', method: 'mwl', zones: { 'Europe/Athens': [city('athens', 'Athens', 'أثينا', 37.98, 23.73)] } },
  { code: 'IE', en: 'Ireland', ar: 'أيرلندا', method: 'mwl', zones: { 'Europe/Dublin': [city('dublin', 'Dublin', 'دبلن', 53.35, -6.26)] } },
  { code: 'BA', en: 'Bosnia and Herzegovina', ar: 'البوسنة والهرسك', method: 'mwl', zones: { 'Europe/Sarajevo': [city('sarajevo', 'Sarajevo', 'سراييفو', 43.86, 18.41)] } },
  { code: 'RO', en: 'Romania', ar: 'رومانيا', method: 'mwl', zones: { 'Europe/Bucharest': [city('bucharest', 'Bucharest', 'بوخارست', 44.43, 26.1)] } },
  { code: 'PL', en: 'Poland', ar: 'بولندا', method: 'mwl', zones: { 'Europe/Warsaw': [city('warsaw', 'Warsaw', 'وارسو', 52.23, 21.01)] } },
  { code: 'RU', en: 'Russia', ar: 'روسيا', method: 'mwl', zones: { 'Europe/Moscow': [city('moscow', 'Moscow', 'موسكو', 55.76, 37.62), city('grozny', 'Grozny', 'غروزني', 43.32, 45.69)] } },
  {
    code: 'US',
    en: 'United States',
    ar: 'أمريكا',
    method: 'northAmerica',
    zones: {
      'America/New_York': [
        city('newYork', 'New York', 'نيويورك', 40.71, -74.01),
        city('philadelphia', 'Philadelphia', 'فيلادلفيا', 39.95, -75.17),
        city('washington', 'Washington', 'واشنطن', 38.91, -77.04),
        city('boston', 'Boston', 'بوسطن', 42.36, -71.06),
        city('atlanta', 'Atlanta', 'أتلانتا', 33.75, -84.39),
        city('miami', 'Miami', 'ميامي', 25.76, -80.19),
      ],
      'America/Detroit': [city('detroit', 'Detroit and Dearborn', 'ديترويت وديربورن', 42.33, -83.05)],
      'America/Chicago': [
        city('chicago', 'Chicago', 'شيكاغو', 41.88, -87.63),
        city('houston', 'Houston', 'هيوستن', 29.76, -95.37),
        city('dallas', 'Dallas', 'دالاس', 32.78, -96.8),
        city('minneapolis', 'Minneapolis', 'مينيابوليس', 44.98, -93.27),
      ],
      'America/Denver': [city('denver', 'Denver', 'دنفر', 39.74, -104.99)],
      'America/Phoenix': [city('phoenix', 'Phoenix', 'فينيكس', 33.45, -112.07)],
      'America/Los_Angeles': [
        city('losAngeles', 'Los Angeles', 'لوس أنجلوس', 34.05, -118.24),
        city('sanFrancisco', 'San Francisco', 'سان فرانسيسكو', 37.77, -122.42),
        city('sanDiego', 'San Diego', 'سان دييغو', 32.72, -117.16),
        city('seattle', 'Seattle', 'سياتل', 47.61, -122.33),
      ],
    },
  },
  {
    code: 'CA',
    en: 'Canada',
    ar: 'كندا',
    method: 'northAmerica',
    zones: {
      'America/Toronto': [
        city('toronto', 'Toronto', 'تورونتو', 43.65, -79.38),
        city('montreal', 'Montreal', 'مونتريال', 45.5, -73.57),
        city('ottawa', 'Ottawa', 'أوتاوا', 45.42, -75.7),
        city('windsor', 'Windsor', 'وندسور', 42.31, -83.04),
      ],
      'America/Edmonton': [city('calgary', 'Calgary', 'كالغاري', 51.05, -114.07), city('edmonton', 'Edmonton', 'إدمونتون', 53.55, -113.49)],
      'America/Vancouver': [city('vancouver', 'Vancouver', 'فانكوفر', 49.28, -123.12)],
    },
  },
  {
    code: 'BR',
    en: 'Brazil',
    ar: 'البرازيل',
    method: 'mwl',
    zones: { 'America/Sao_Paulo': [city('saoPaulo', 'São Paulo', 'ساو باولو', -23.55, -46.63), city('fozDoIguacu', 'Foz do Iguaçu', 'فوز دو إيغواسو', -25.55, -54.59)] },
  },
  { code: 'AR', en: 'Argentina', ar: 'الأرجنتين', method: 'mwl', zones: { 'America/Argentina/Buenos_Aires': [city('buenosAires', 'Buenos Aires', 'بوينس آيرس', -34.6, -58.38)] } },
  { code: 'VE', en: 'Venezuela', ar: 'فنزويلا', method: 'mwl', zones: { 'America/Caracas': [city('caracas', 'Caracas', 'كاراكاس', 10.49, -66.88)] } },
  {
    code: 'NG',
    en: 'Nigeria',
    ar: 'نيجيريا',
    method: 'mwl',
    zones: { 'Africa/Lagos': [city('lagos', 'Lagos', 'لاغوس', 6.52, 3.38), city('kano', 'Kano', 'كانو', 12.0, 8.52), city('abuja', 'Abuja', 'أبوجا', 9.06, 7.49)] },
  },
  { code: 'SN', en: 'Senegal', ar: 'السنغال', method: 'mwl', zones: { 'Africa/Dakar': [city('dakar', 'Dakar', 'داكار', 14.69, -17.45)] } },
  { code: 'CI', en: 'Ivory Coast', ar: 'ساحل العاج', method: 'mwl', zones: { 'Africa/Abidjan': [city('abidjan', 'Abidjan', 'أبيدجان', 5.35, -4.02)] } },
  { code: 'GH', en: 'Ghana', ar: 'غانا', method: 'mwl', zones: { 'Africa/Accra': [city('accra', 'Accra', 'أكرا', 5.6, -0.19)] } },
  { code: 'ML', en: 'Mali', ar: 'مالي', method: 'mwl', zones: { 'Africa/Bamako': [city('bamako', 'Bamako', 'باماكو', 12.64, -8.0)] } },
  { code: 'TD', en: 'Chad', ar: 'تشاد', method: 'mwl', zones: { 'Africa/Ndjamena': [city('ndjamena', 'N’Djamena', 'إنجامينا', 12.13, 15.06)] } },
  { code: 'ET', en: 'Ethiopia', ar: 'إثيوبيا', method: 'mwl', zones: { 'Africa/Addis_Ababa': [city('addisAbaba', 'Addis Ababa', 'أديس أبابا', 9.03, 38.74)] } },
  { code: 'KE', en: 'Kenya', ar: 'كينيا', method: 'mwl', zones: { 'Africa/Nairobi': [city('nairobi', 'Nairobi', 'نيروبي', -1.29, 36.82)] } },
  { code: 'TZ', en: 'Tanzania', ar: 'تنزانيا', method: 'mwl', zones: { 'Africa/Dar_es_Salaam': [city('darEsSalaam', 'Dar es Salaam', 'دار السلام', -6.79, 39.21)] } },
  {
    code: 'ZA',
    en: 'South Africa',
    ar: 'جنوب أفريقيا',
    method: 'mwl',
    zones: { 'Africa/Johannesburg': [city('johannesburg', 'Johannesburg', 'جوهانسبرغ', -26.2, 28.05), city('capeTown', 'Cape Town', 'كيب تاون', -33.92, 18.42)] },
  },
  {
    code: 'PK',
    en: 'Pakistan',
    ar: 'باكستان',
    method: 'mwl',
    zones: {
      'Asia/Karachi': [
        city('karachi', 'Karachi', 'كراتشي', 24.86, 67.01),
        city('lahore', 'Lahore', 'لاهور', 31.55, 74.34),
        city('islamabad', 'Islamabad', 'إسلام آباد', 33.68, 73.05),
      ],
    },
  },
  {
    code: 'IN',
    en: 'India',
    ar: 'الهند',
    method: 'mwl',
    zones: {
      'Asia/Kolkata': [
        city('delhi', 'Delhi', 'دلهي', 28.61, 77.21),
        city('mumbai', 'Mumbai', 'مومباي', 19.08, 72.88),
        city('hyderabad', 'Hyderabad', 'حيدر آباد', 17.39, 78.49),
        city('kolkata', 'Kolkata', 'كولكاتا', 22.57, 88.36),
        city('kochi', 'Kochi', 'كوتشي', 9.93, 76.27),
      ],
    },
  },
  { code: 'BD', en: 'Bangladesh', ar: 'بنغلاديش', method: 'mwl', zones: { 'Asia/Dhaka': [city('dhaka', 'Dhaka', 'دكا', 23.81, 90.41)] } },
  { code: 'AF', en: 'Afghanistan', ar: 'أفغانستان', method: 'mwl', zones: { 'Asia/Kabul': [city('kabul', 'Kabul', 'كابل', 34.53, 69.17)] } },
  { code: 'UZ', en: 'Uzbekistan', ar: 'أوزبكستان', method: 'mwl', zones: { 'Asia/Tashkent': [city('tashkent', 'Tashkent', 'طشقند', 41.3, 69.24)] } },
  { code: 'KZ', en: 'Kazakhstan', ar: 'كازاخستان', method: 'mwl', zones: { 'Asia/Almaty': [city('almaty', 'Almaty', 'ألماتي', 43.24, 76.89)] } },
  { code: 'AZ', en: 'Azerbaijan', ar: 'أذربيجان', method: 'mwl', zones: { 'Asia/Baku': [city('baku', 'Baku', 'باكو', 40.41, 49.87)] } },
  {
    code: 'ID',
    en: 'Indonesia',
    ar: 'إندونيسيا',
    method: 'southeastAsia',
    zones: { 'Asia/Jakarta': [city('jakarta', 'Jakarta', 'جاكرتا', -6.21, 106.85), city('surabaya', 'Surabaya', 'سورابايا', -7.26, 112.75), city('medan', 'Medan', 'ميدان', 3.6, 98.67)] },
  },
  { code: 'MY', en: 'Malaysia', ar: 'ماليزيا', method: 'southeastAsia', zones: { 'Asia/Kuala_Lumpur': [city('kualaLumpur', 'Kuala Lumpur', 'كوالالمبور', 3.14, 101.69)] } },
  { code: 'SG', en: 'Singapore', ar: 'سنغافورة', method: 'southeastAsia', zones: { 'Asia/Singapore': [city('singapore', 'Singapore', 'سنغافورة', 1.35, 103.82)] } },
  { code: 'CN', en: 'China', ar: 'الصين', method: 'mwl', zones: { 'Asia/Shanghai': [city('guangzhou', 'Guangzhou', 'غوانغتشو', 23.13, 113.26), city('beijing', 'Beijing', 'بكين', 39.9, 116.4)] } },
  { code: 'JP', en: 'Japan', ar: 'اليابان', method: 'mwl', zones: { 'Asia/Tokyo': [city('tokyo', 'Tokyo', 'طوكيو', 35.68, 139.69)] } },
  {
    code: 'AU',
    en: 'Australia',
    ar: 'أستراليا',
    method: 'mwl',
    zones: {
      'Australia/Sydney': [city('sydney', 'Sydney', 'سيدني', -33.87, 151.21)],
      'Australia/Melbourne': [city('melbourne', 'Melbourne', 'ملبورن', -37.81, 144.96)],
      'Australia/Brisbane': [city('brisbane', 'Brisbane', 'بريزبن', -27.47, 153.03)],
      'Australia/Perth': [city('perth', 'Perth', 'بيرث', -31.95, 115.86)],
    },
  },
  { code: 'NZ', en: 'New Zealand', ar: 'نيوزيلندا', method: 'mwl', zones: { 'Pacific/Auckland': [city('auckland', 'Auckland', 'أوكلاند', -36.85, 174.76)] } },
];

/** Older names some phones still give a time zone. */
const ZONE_ALIASES: Readonly<Record<string, string>> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Istanbul': 'Europe/Istanbul',
  'Asia/Tel_Aviv': 'Asia/Jerusalem',
  'Africa/Asmera': 'Africa/Addis_Ababa',
  'US/Eastern': 'America/New_York',
  'US/Central': 'America/Chicago',
  'US/Pacific': 'America/Los_Angeles',
};

export interface City {
  id: CityId;
  name: string;
  country: string;
  latitude: number;
  longitude: number;
  method: PrayerMethod;
}

interface Entry {
  city: City;
  zone: string;
  countryCode: string;
  /** Both names of the city and its country, for the search. */
  text: string;
}

const ENTRIES: readonly Entry[] = COUNTRIES.flatMap((c) =>
  Object.entries(c.zones).flatMap(([zone, rows]) =>
    rows.map((r) => ({
      city: { id: r.id, name: r[language], country: c[language], latitude: r.at[0], longitude: r.at[1], method: c.method },
      zone,
      countryCode: c.code,
      text: language === 'ar' ? `${r.ar} ${r.en} ${c.ar} ${c.en}` : `${r.en} ${r.ar} ${c.en} ${c.ar}`,
    })),
  ),
);

const BY_ID: ReadonlyMap<CityId, City> = new Map(ENTRIES.map((e) => [e.city.id, e.city]));

/** The largest city on the phone's clock, else in the phone's country; null where neither is known. */
export function cityOfPhone(zone: string | null = timeZone, country: string | null = region): City | null {
  const wanted = zone === null ? null : (ZONE_ALIASES[zone] ?? zone);
  return (ENTRIES.find((e) => e.zone === wanted) ?? ENTRIES.find((e) => e.countryCode === country))?.city ?? null;
}

/** The city picked, or the phone's while none is (or one this version doesn't have). */
export const cityFor = (id: CityId | null): City | null => (id === null ? undefined : BY_ID.get(id)) ?? cityOfPhone();

/** Cities by name or country, in either language; without a query, those of the phone's country. */
export function findCities(query: string, limit = 12): City[] {
  if (query.trim() === '') return ENTRIES.filter((e) => e.countryCode === (region ?? '')).map((e) => e.city).slice(0, limit);
  return searchByText(ENTRIES, (e) => e.text, query).map((e) => e.city).slice(0, limit);
}

/** Every city, for the tests. */
export const ALL_CITIES: readonly City[] = ENTRIES.map((e) => e.city);
