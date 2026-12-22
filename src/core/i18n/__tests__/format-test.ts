import {
  formatDate,
  formatDayLong,
  formatDays,
  formatWeeks,
  formatDecimal,
  formatDuration,
  formatInteger,
  formatNumber,
  formatShortDate,
  formatSigned,
  parseDecimal,
} from '../format';

const LRM = '‎';

describe('format', () => {
  test('formatNumber uses Western digits and never shows -0', () => {
    expect(formatNumber(75.53, 1)).toBe('75.5');
    expect(formatNumber(-0.04, 1)).toBe('0.0');
    expect(formatNumber(2600)).toBe('2600');
  });

  test('formatSigned keeps the sign in front inside RTL text', () => {
    expect(formatSigned(0.3, 1)).toBe(`${LRM}+0.3`);
    expect(formatSigned(-0.25, 2)).toBe(`${LRM}-0.25`);
    expect(formatSigned(0.01, 1)).toBe('0.0');
  });

  test('Arabic dates with Levantine month names', () => {
    expect(formatDayLong('2026-10-24')).toBe('السبت 24 تشرين الأول');
    expect(formatDate('2026-01-05')).toBe('5 كانون الثاني 2026');
    expect(formatShortDate('2026-10-17')).toBe('17 تشرين الأول');
  });

  test('formatDecimal trims trailing zeros down to a minimum', () => {
    expect(formatDecimal(75, 1, 2)).toBe('75.0');
    expect(formatDecimal(74.55, 1, 2)).toBe('74.55');
    expect(formatDecimal(74.5, 1, 2)).toBe('74.5');
    expect(formatDecimal(74.25, 0, 2)).toBe('74.25');
    expect(formatDecimal(74, 0, 2)).toBe('74');
  });

  test('parseDecimal accepts Western and Arabic digits and separators', () => {
    expect(parseDecimal('75.3')).toBe(75.3);
    expect(parseDecimal(' 75,3 ')).toBe(75.3);
    expect(parseDecimal('٧٥٫٣')).toBe(75.3);
    expect(parseDecimal('۷۵.۳')).toBe(75.3);
    expect(parseDecimal('75')).toBe(75);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('75.')).toBeNull();
    expect(parseDecimal('-75')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
  });

  test('parseDecimal tells thousands from a decimal comma', () => {
    expect(parseDecimal('1,850')).toBe(1850);
    expect(parseDecimal('12,500.5')).toBe(12500.5);
    expect(parseDecimal('١٬٨٥٠')).toBe(1850);
    expect(parseDecimal('82,55')).toBe(82.55);
    expect(parseDecimal('0,125')).toBe(0.125);
    expect(parseDecimal('1,85,0')).toBeNull();
  });

  test('formatInteger and formatDuration', () => {
    expect(formatInteger(8532)).toBe('8,532');
    expect(formatInteger(1234567.4)).toBe('1,234,567');
    expect(formatInteger(950)).toBe('950');
    expect(formatDuration(445)).toBe('7 س 25 د');
    expect(formatDuration(40)).toBe('40 د');
    expect(formatDuration(540)).toBe('9 س');
  });

  test('formatWeeks uses the right Arabic plural', () => {
    expect([1, 2, 3, 10, 11].map(formatWeeks)).toEqual(['أسبوع واحد', 'أسبوعان', '3 أسابيع', '10 أسابيع', '11 أسبوعاً']);
  });

  test('formatDays uses the right Arabic plural', () => {
    expect(formatDays(1)).toBe('يوم واحد');
    expect(formatDays(2)).toBe('يومان');
    expect(formatDays(7)).toBe('7 أيام');
    expect(formatDays(21)).toBe('21 يوماً');
  });
});
