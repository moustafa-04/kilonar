import { addDays } from '@/core/dates';

import type { DigestionDay } from '../../types';
import { foodLinks, supplementTrial, supplementTrials, tagEffects } from '../digestion';

const TO = '2027-01-31';
const day = (date: string, bloat: number | null, over: Partial<DigestionDay> = {}): DigestionDay => ({
  date,
  bloat,
  bowel: null,
  visit: null,
  consistency: null,
  complete: null,
  tags: [],
  otherText: null,
  supplements: {},
  ...over,
});
/** `n` consecutive dates ending on `to`, oldest first. */
const dates = (n: number, to = TO) => Array.from({ length: n }, (_, i) => addDays(to, i - n + 1));

describe('tags against bloating', () => {
  test('under 14 scored days: no analysis, only how many are left', () => {
    const days = dates(13).map((d, i) => day(d, i % 2 === 0 ? 4 : 1, { tags: i % 2 === 0 ? ['legumes'] : [] }));
    expect(tagEffects(days, TO)).toEqual({ scoredDays: 13, ready: false, effects: [] });
    // Days without a bloat number don't count.
    expect(tagEffects([...days, day(addDays(TO, -20), null, { tags: ['fried'] })], TO).ready).toBe(false);
  });

  test('mean bloat with each tag against without, the biggest difference first', () => {
    const days = dates(20).map((d, i) =>
      day(d, i % 4 === 0 ? 5 : i % 4 === 1 ? 3 : 1, {
        tags: i % 4 === 0 ? ['legumes', 'onionGarlic'] : i % 4 === 1 ? ['lactose'] : i % 4 === 2 ? ['spicy'] : [],
      }),
    );
    const { ready, effects } = tagEffects(days, TO);
    expect(ready).toBe(true);
    expect(effects.map((e) => [e.tag, e.withDays, e.withoutDays])).toEqual([
      ['legumes', 5, 15],
      ['onionGarlic', 5, 15],
      ['lactose', 5, 15],
      ['spicy', 5, 15],
    ]);
    expect(effects[0]?.withAvg).toBe(5);
    expect(effects[0]?.diff).toBeCloseTo(5 - 25 / 15);
    // A tag that goes with less bloating still shows, below zero.
    expect(effects.at(-1)?.diff).toBeLessThan(0);
  });

  test('a tag needs 3 days on each side', () => {
    const days = dates(16).map((d, i) => day(d, 4, { tags: i < 2 ? ['wheat'] : [] }));
    expect(tagEffects(days, TO).effects).toEqual([]);
  });
});

describe('foods from the food app', () => {
  test('a food counts for its day and the next; nothing before 14 scored days', () => {
    const days = dates(16).map((d, i) => day(d, i % 3 === 1 ? 4 : 1));
    const foods = new Map(dates(17).map((d, i) => [d, i % 3 === 1 ? ['Hummus', 'Rice'] : ['Rice']] as const));
    expect(foodLinks(days, foods, TO).map((l) => l.name)).toEqual(['Hummus']);
    expect(foodLinks(days.slice(0, 13), foods, TO)).toEqual([]);
  });
});

describe('a supplement before and after its first day', () => {
  const OIL = 'Peppermint oil';
  const before = dates(10, '2027-01-21').map((d) => day(d, 3));
  const after = (bloat: number, n = 10) => dates(n).map((d) => day(d, bloat, { supplements: { [OIL]: 2 } }));

  test('nothing before the first capsule', () => {
    expect(supplementTrial(before, TO, OIL)).toBeNull();
  });

  test('waiting until 14 scored days with 5 on each side', () => {
    expect(supplementTrial([...before, ...after(1, 3)], TO, OIL)).toMatchObject({ verdict: 'waiting', beforeDays: 10, afterDays: 3, drop: null });
  });

  test('less, more or about the same bloating from the first day on', () => {
    expect(supplementTrial([...before, ...after(2)], TO, OIL)).toMatchObject({ verdict: 'helps', since: '2027-01-22', beforeAvg: 3, afterAvg: 2, drop: 1 });
    expect(supplementTrial([...before, ...after(3.75)], TO, OIL)).toMatchObject({ verdict: 'worse' });
    expect(supplementTrial([...before, ...after(2.75)], TO, OIL)).toMatchObject({ verdict: 'noClear' });
  });

  test('days after the first count even without a capsule that day', () => {
    const mixed = [...before, ...after(2).map((d, i) => (i % 2 === 0 ? d : { ...d, supplements: {} }))];
    expect(supplementTrial(mixed, TO, OIL)).toMatchObject({ afterDays: 10, afterAvg: 2 });
  });

  test('each one taken has its own trial, the newest first', () => {
    const days = [...before, ...after(2).map((d, i) => (i < 5 ? d : { ...d, supplements: { [OIL]: 2, Probiotic: 1 } }))];
    expect(supplementTrials(days, TO).map((t) => [t.name, t.since])).toEqual([
      ['Probiotic', '2027-01-27'],
      [OIL, '2027-01-22'],
    ]);
  });
});
