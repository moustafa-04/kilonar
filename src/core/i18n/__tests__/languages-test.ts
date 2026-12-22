import { readFileSync } from 'node:fs';
import path from 'node:path';

import { inEnglish } from '@/test-utils/in-english';

const SRC = path.resolve(__dirname, '../../..');
const MODULES = ['core/i18n', 'modules/health', 'modules/health/setup', 'modules/gym', 'modules/patterns'];
const ARABIC = /[\u0600-\u06ff]/;

/** Lines with Arabic letters, comments left out. */
const arabicLines = (source: string) => source.split('\n').filter((line) => ARABIC.test(line) && !/^\s*(\/\/|\/?\*)/.test(line));

/** Every text in a value, with the way to it. */
function texts(value: unknown, at = ''): [string, string][] {
  if (typeof value === 'string') return [[at, value]];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, v]) => texts(v, at ? `${at}.${key}` : key));
}

describe('the two languages', () => {
  test.each(MODULES)('%s: no Arabic left in the English texts', (module) => {
    expect(arabicLines(readFileSync(path.join(SRC, module, 'strings/en.ts'), 'utf8'))).toEqual([]);
  });

  test('the metrics of the discoveries are named in both', () => {
    const load = () => ({
      ...(require('@/modules/health/strings/metrics') as typeof import('@/modules/health/strings/metrics')).metricWords,
      ...(require('@/modules/gym/strings/metrics') as typeof import('@/modules/gym/strings/metrics')).metricWords,
    });
    const english = inEnglish(load);
    expect(Object.keys(english)).toEqual(Object.keys(load()));
    expect(texts(english).filter(([, text]) => ARABIC.test(text))).toEqual([]);
  });

  test.each(MODULES)('%s: a text left empty in one is meant to be: it is empty in the other', (module) => {
    const load = () => require(path.join(SRC, module, 'strings')) as Record<string, unknown>;
    const empty = (strings: unknown) => texts(strings).flatMap(([at, text]) => (text.trim() === '' ? [at] : []));
    expect(texts(load()).length).toBeGreaterThan(20);
    expect(empty(inEnglish(load))).toEqual(empty(load()));
  });
});
