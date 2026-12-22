import { inAppDirection } from '../direction';
import { formatSigned } from '../format';

const RLM = '\u200f';
const LRM = '\u200e';

test('an Arabic line that opens with English or a signed number is marked as Arabic', () => {
  expect(inAppDirection('Hammer Curl (Dumbbell) ثابت منذ 3 جلسات', true)).toBe(`${RLM}Hammer Curl (Dumbbell) ثابت منذ 3 جلسات`);
  expect(inAppDirection(`${formatSigned(0.23, 2)} كغ`, true)).toBe(`${RLM}${formatSigned(0.23, 2)} كغ`);
});

test('an English line that opens with an Arabic name is marked as English', () => {
  expect(inAppDirection('ظهر + تراي: 4 of 5 exercises', false)).toBe(`${LRM}ظهر + تراي: 4 of 5 exercises`);
});

test('anything else is left as it is', () => {
  for (const text of ['هدفك اليوم 2,470', '3 مرات', 'Bench Press (Barbell)', '85×2، 70×5', formatSigned(0.3, 1), '', `${RLM}Lean bulk: ضمن الهدف`]) {
    expect(inAppDirection(text, true)).toBe(text);
  }
  for (const text of ['Your target today is 2,470', '3 times', 'ظهر + تراي', '85×2, 70×5', formatSigned(0.3, 1), '', `${LRM}ظهر: on plan`]) {
    expect(inAppDirection(text, false)).toBe(text);
  }
});
