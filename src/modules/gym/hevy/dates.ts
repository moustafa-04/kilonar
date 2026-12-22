/** Months the way Hevy's exports shorten them, January to December, one line for each language it speaks. */
const MONTH_WORDS = [
  'jan feb mar apr may jun jul aug sep oct nov dec',
  'يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر',
  'janv févr mars avr mai juin juil août sept oct nov déc',
  'jan feb märz apr mai juni juli aug sept okt nov dez',
  'ene feb mar abr may jun jul ago sept oct nov dic',
  'gen feb mar apr mag giu lug ago set ott nov dic',
  'jan fev mar abr mai jun jul ago set out nov dez',
  'gen febr març abr maig juny jul ag set oct nov des',
  'sty lut mar kwi maj cze lip sie wrz paź lis gru',
  'oca şub mar nis may haz tem ağu eyl eki kas ara',
  'янв февр мар апр мая июн июл авг сент окт нояб дек',
  'जन फ़र मार्च अप्रै मई जून जुल अग सित अक्टू नव दिस',
];

/** "Févr." → "fevr": lower case, no accents, no dot. */
const plain = (word: string) => word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u0653-\u0655.]/g, '');

const MONTHS = new Map(MONTH_WORDS.flatMap((words) => words.split(' ').map((word, i): [string, number] => [plain(word), i + 1])));

/** No word means two different months in any two of the languages, so a longer form ("marzo", "июня") is safe to match by how it starts. */
function monthOf(text: string): number {
  const number = /^(\d{1,2})[月월]?$/.exec(text);
  if (number) return Number(number[1]);
  const word = plain(text);
  for (let length = word.length; length >= 2; length--) {
    const month = MONTHS.get(word.slice(0, length));
    if (month) return month;
  }
  return 0;
}

/** Words around a 12-hour time, and the hours each adds. */
const HALVES: Record<string, number> = { am: 0, pm: 12, 오전: 0, 오후: 12, 凌晨: 0, 清晨: 0, 上午: 0, 中午: 12, 下午: 12, 晚上: 12 };

const CLOCK = '[,\\s]*(?<before>[^\\d\\s,:]+)?\\s*(?<h>\\d{1,2}):(?<min>\\d{2})(?::\\d{2})?\\s*(?<after>[AaPp][Mm])?$';

/** The app writes "23 Oct 2026, 18:40" in its language; hevy.com writes the date as the language does. */
const SHAPES = [
  '^(?<d>\\d{1,2}) (?:de )?(?<m>[^\\s,]+) (?:de )?(?<y>\\d{4})(?: г\\.)?', // 23 Oct 2026, 23 de out. de 2026, 23 окт. 2026 г.
  '^(?<m>[^\\s\\d,]+) (?<d>\\d{1,2}), (?<y>\\d{4})', // Oct 23, 2026
  '^(?<d>\\d{1,2})\\.(?<m>\\d{1,2})\\.(?<y>\\d{4})', // 23.10.2026
  '^(?<y>\\d{4})[-/.年]\\s*(?<m>\\d{1,2})[-/.月]\\s*(?<d>\\d{1,2})[.日T]?', // 2026-10-23, 2026/10/23, 2026. 10. 23., 2026年10月23日
].map((date) => new RegExp(date + CLOCK));

const pad = (n: number) => String(n).padStart(2, '0');

/** A date and time in any language Hevy exports in → "2026-10-23T18:40", or null. */
export function parseHevyDateTime(value: string): string | null {
  for (const shape of SHAPES) {
    const parts = shape.exec(value.trim())?.groups;
    if (!parts) continue;
    const month = monthOf(parts.m ?? '');
    const day = Number(parts.d);
    const half = (parts.before ?? parts.after)?.toLowerCase();
    const adds = half === undefined ? 0 : HALVES[half];
    const hour = half === undefined ? Number(parts.h) : (Number(parts.h) % 12) + (adds ?? 0);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || adds === undefined) return null;
    return `${parts.y}-${pad(month)}-${pad(day)}T${pad(hour)}:${parts.min}`;
  }
  return null;
}
