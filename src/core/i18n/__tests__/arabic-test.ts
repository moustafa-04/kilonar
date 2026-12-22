import { oblique } from '../arabic';
import { formatDays, formatWeeks } from '../format';

test('after a preposition only the dual changes', () => {
  expect([1, 2, 3, 11].map((n) => `بعد ${oblique(formatDays(n))}`)).toEqual(['بعد يوم واحد', 'بعد يومين', 'بعد 3 أيام', 'بعد 11 يوماً']);
  expect(oblique(formatWeeks(2))).toBe('أسبوعين');
});
