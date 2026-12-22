import type { MetricDef } from '@/core/modules/types';
import { inEnglish } from '@/test-utils/in-english';

import type { Finding } from '../types';

const { renderFinding } = inEnglish(() => require('../render') as typeof import('../render'));

// A date in the running year is written without it.
beforeAll(() => jest.useFakeTimers({ now: new Date('2026-11-01T12:00:00') }));
afterAll(() => jest.useRealTimers());

const base = { area: 'body', direction: 'higher', role: 'both', minEffect: 1 } as const;
const defs = new Map<string, MetricDef>(
  (
    [
      { ...base, id: 'sleep', label: 'sleep', unit: 'min', kind: 'continuous', family: 'sleep', display: 'duration', decimals: 0, thresholds: [360, 420], streakBelow: 390 },
      { ...base, id: 'steps', label: 'steps', unit: '', agreement: 'plural', kind: 'continuous', family: 'steps', display: 'count', decimals: 0 },
      { ...base, id: 'pulse', label: 'resting heart rate', unit: 'bpm', kind: 'continuous', family: 'hr', decimals: 0 },
      { ...base, id: 'trained', label: 'training', unit: '', kind: 'binary', family: 'gym', binaryLabels: ['rest days', 'training days'], decimals: 0 },
      {
        ...base,
        id: 'target',
        label: 'calories against your target',
        unit: 'kcal',
        agreement: 'plural',
        kind: 'continuous',
        family: 'food',
        decimals: 0,
        thresholds: [0],
        cut: { when: ['your calories are under your target', 'they reach it or go over'], short: ['Under target', 'Target or over'] },
      },
    ] satisfies MetricDef[]
  ).map((d) => [d.id, d]),
);

const finding = (f: Partial<Finding>): Finding => ({
  key: 'k',
  detector: 'relationship',
  b: 'pulse',
  lag: 0,
  n: 64,
  p: 0.001,
  q: 0.01,
  score: 0.5,
  effect: 0.4,
  diff: 3,
  groups: [
    { id: 'low', mean: 1, n: 30 },
    { id: 'high', mean: -2, n: 34 },
  ],
  stable: true,
  from: '2026-01-01',
  to: '2026-10-01',
  params: {},
  ...f,
});
const sentence = (f: Partial<Finding>) => renderFinding(finding(f), defs)?.sentence;

test('two metrics against their usual', () => {
  expect(sentence({ a: 'sleep', diff: -3, lag: 1 })).toBe(
    'When your sleep is longer than usual, your resting heart rate is usually 3 bpm lower the next day, compared with days when it is shorter.',
  );
  expect(sentence({ a: 'steps', b: 'sleep', diff: 24 })).toBe(
    'When your steps are more than usual, your sleep is usually 24 min longer on the same day, compared with days when they are fewer.',
  );
});

test('under one value against another or above', () => {
  const f = finding({ detector: 'threshold', a: 'sleep', diff: -4, params: { lo: 360, hi: 420 } });
  const rendered = renderFinding(f, defs);
  expect(rendered?.sentence).toBe(
    'When your sleep is under 6 h, your resting heart rate is usually 4 bpm higher on the same day, compared with days when it is 7 h or more.',
  );
  expect(rendered?.bars.map((b) => b.label)).toEqual(['Under 6 h', '7 h or more']);
});

test('a cut at the target is told in its own words', () => {
  const f = finding({ detector: 'threshold', a: 'target', diff: -4, params: { lo: 0, hi: 0 } });
  const rendered = renderFinding(f, defs);
  expect(rendered?.sentence).toBe(
    'When your calories are under your target, your resting heart rate is usually 4 bpm higher on the same day, compared with days when they reach it or go over.',
  );
  expect(rendered?.bars.map((b) => b.label)).toEqual(['Under target', 'Target or over']);
});

test('two kinds of day, days in a row, a weekday', () => {
  expect(sentence({ detector: 'threshold', a: 'trained', b: 'sleep', diff: 30, params: { lo: 0, hi: 1 } })).toBe(
    'On rest days, your sleep is usually 30 min shorter on the same day, compared with training days.',
  );
  expect(sentence({ detector: 'streak', a: 'sleep', diff: -5 })).toBe(
    'After two or more days in a row with your sleep under 6 h 30 min, your resting heart rate is usually 5 bpm higher on the same day, compared with ordinary days.',
  );
  expect(sentence({ detector: 'weekday', b: 'steps', diff: 2400, params: { weekday: 1 } })).toBe(
    'On Mondays, your steps are usually 2,400 more than on the other days of the week.',
  );
});

test('weekdays that stand out together are told together', () => {
  const week = (means: readonly number[]) => means.map((mean, id) => ({ id: String(id), mean, n: 10 }));
  const text = (means: readonly number[], weekday: number) => sentence({ detector: 'weekday', b: 'steps', diff: 1, groups: week(means), params: { weekday } });
  // A weekend, in the order it comes; the difference is against the five other days.
  expect(text([-2000, 200, 300, 200, 300, 200, -1800], 0)).toBe('On Saturdays and Sundays, your steps are usually 2,140 fewer than on the other days of the week.');
  expect(text([200, 300, 200, 300, 200, -2000, -1700], 5)).toContain('On Fridays and Saturdays, ');
  // A Tuesday half as far out stays with the rest.
  expect(text([200, 300, -900, 300, 200, -2000, -1700], 5)).toContain('On Fridays and Saturdays, ');
  expect(text([-1900, 300, 200, 300, 200, -2000, -1700], 5)).toContain('On Fridays, Saturdays and Sundays, ');
});

test('no percentage of a clock time or of something around zero', () => {
  const groups = [
    { id: 'before', mean: 300, n: 40 },
    { id: 'after', mean: 340, n: 40 },
  ];
  const params = { date: '2026-10-03', pct: 13 };
  const pulse = defs.get('pulse');
  if (!pulse) throw new Error('no metric');
  const text = (over: Partial<MetricDef>) =>
    renderFinding(finding({ detector: 'changePoint', b: 'm', diff: 40, groups, params }), new Map([['m', { ...pulse, id: 'm', ...over }]]))?.sentence;
  expect(text({})).toContain('(13%)');
  expect(text({ display: 'clockFrom18' })).not.toContain('%');
  expect(text({ signed: true })).not.toContain('%');
});

test('a change of level, with an event only when it was saved in this language', () => {
  const params = { date: '2026-10-03', pct: -8.9, event: 'the start of your muscle gain phase', eventDate: '2026-10-05' };
  const groups = [
    { id: 'before', mean: 450, n: 40 },
    { id: 'after', mean: 410, n: 40 },
  ];
  const start = 'Since about 3 Oct, your sleep has been 40 min shorter (9%): from 7 h 30 min to 6 h 50 min on average';
  expect(sentence({ detector: 'changePoint', b: 'sleep', diff: -40, groups, params })).toBe(
    `${start}, around the same time as the start of your muscle gain phase on 5 Oct.`,
  );
  expect(sentence({ detector: 'changePoint', b: 'sleep', diff: -40, groups, params: { ...params, event: 'بداية التضخيم' } })).toBe(`${start}.`);
});
