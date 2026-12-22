import { addDays, weekdayOf } from '@/core/dates';
import type { MetricCatalog } from '@/core/modules/active-modules';
import type { MetricDef } from '@/core/modules/types';

import { bestSplit } from '../detectors/change-point';
import { buildFeatures, deviationFromBaseline, streakSeries } from '../features';
import { detectPatterns } from '../run';
import { mulberry32 } from '../stats';

function normal(random: () => number): number {
  const u = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

const START = '2026-01-01';
const days = (n: number) => Array.from({ length: n }, (_, i) => addDays(START, i));

const metric = (id: string, overrides: Partial<MetricDef> = {}): MetricDef => ({
  id,
  label: id,
  unit: '',
  area: 'body',
  direction: 'neutral',
  kind: 'continuous',
  role: 'both',
  minEffect: 1000, // effect size (Cliff's δ) decides in these tests
  family: id,
  decimals: 1,
  ...overrides,
});

function catalog(defs: MetricDef[], values: Record<string, (number | null)[]>, dates: string[]): MetricCatalog {
  return {
    defs,
    values: new Map(
      Object.entries(values).map(([id, list]) => [
        id,
        new Map(dates.flatMap((d, i) => (list[i] === null || list[i] === undefined ? [] : [[d, list[i] as number]]))),
      ]),
    ),
    events: [],
  };
}

async function run(c: MetricCatalog, dates: string[]) {
  return detectPatterns(buildFeatures(c, dates[0] ?? START, dates.at(-1) ?? START), {}, { yieldToUi: false });
}

describe('features', () => {
  test('deviation from the previous 28 days; needs 7 values first', () => {
    const d = days(10);
    const s = new Map(d.map((date, i) => [date, i < 9 ? 10 : 15]));
    const dev = deviationFromBaseline(s);
    expect(dev.has(d[6] ?? '')).toBe(false);
    expect(dev.get(d[7] ?? '')).toBe(0);
    expect(dev.get(d[9] ?? '')).toBe(5);
  });

  test('streaks count bad days in a row; a missing day breaks them', () => {
    const d = days(6);
    const s = new Map([
      [d[0] ?? '', 300],
      [d[1] ?? '', 300],
      [d[2] ?? '', 450],
      [d[3] ?? '', 300],
      [d[5] ?? '', 300],
    ]);
    const streak = streakSeries(s, 390);
    expect([...streak.values()]).toEqual([1, 2, 0, 1, 1]);
  });

  test('best split finds a level shift', () => {
    const values = [...Array<number>(30).fill(0), ...Array<number>(30).fill(3)].map((v, i) => v + (i % 3) * 0.1);
    expect(bestSplit(values).index).toBe(30);
  });
});

describe('detectors find planted effects', () => {
  test('relationship at lag 1: sleep tonight → performance tomorrow', async () => {
    const r = mulberry32(21);
    const d = days(160);
    const sleep = d.map(() => 420 + 45 * normal(r));
    const perf = d.map((_, i) => 0.03 * ((sleep[i - 1] ?? 420) - 420) + normal(r));
    const { findings } = await run(
      catalog(
        [metric('sleep', { role: 'driver' }), metric('perf', { role: 'outcome', detrended: true })],
        { sleep, perf },
        d,
      ),
      d,
    );
    const f = findings.find((x) => x.a === 'sleep' && x.b === 'perf');
    expect(f).toMatchObject({ lag: 1, stable: true });
    expect(f?.diff).toBeGreaterThan(0);
  });

  test('threshold: nights under 6 h vs 7 h+ and next-day performance', async () => {
    const r = mulberry32(22);
    const d = days(150);
    const sleep = d.map(() => 300 + r() * 220);
    const perf = d.map((_, i) => ((sleep[i] ?? 400) < 360 ? -1.2 : 0) + normal(r));
    const { findings } = await run(
      catalog(
        [
          metric('sleep', { role: 'driver', thresholds: [360, 420] }),
          metric('perf', { role: 'outcome', detrended: true }),
        ],
        { sleep, perf },
        d,
      ),
      d,
    );
    const f = findings.find((x) => x.a === 'sleep' && x.b === 'perf');
    expect(f).toBeDefined();
    expect(f?.lag).toBe(0);
    expect(f?.diff).toBeGreaterThan(0.5);
  });

  test('weekday: one weekday is clearly higher', async () => {
    const r = mulberry32(23);
    const d = days(140);
    const weight = d.map((date) => (weekdayOf(date) === 0 ? 0.8 : 0) + 0.5 * normal(r));
    const { findings } = await run(catalog([metric('weight', { detrended: true })], { weight }, d), d);
    const f = findings.find((x) => x.detector === 'weekday' && x.b === 'weight');
    expect(f?.params.weekday).toBe(0);
    expect(f?.diff).toBeGreaterThan(0.5);
  });

  test('streak: two or more short nights in a row', async () => {
    const r = mulberry32(24);
    const d = days(200);
    const sleep = d.map(() => (r() < 0.45 ? 330 : 450) + 20 * normal(r));
    const streak = streakSeries(new Map(d.map((date, i) => [date, sleep[i] ?? 0])), 390);
    const rhr = d.map((date) => ((streak.get(date) ?? 0) >= 2 ? 4 : 0) + 2 * normal(r));
    const { findings } = await run(
      catalog(
        [
          metric('sleep', { role: 'driver', streakBelow: 390 }),
          metric('rhr', { role: 'outcome', detrended: true }),
        ],
        { sleep, rhr },
        d,
      ),
      d,
    );
    expect(findings.some((x) => x.detector === 'streak' && x.b === 'rhr' && x.diff > 2)).toBe(true);
  });

  test('change point: steps drop by a third from day 100', async () => {
    const r = mulberry32(25);
    const d = days(180);
    const steps = d.map((_, i) => (i < 100 ? 9000 : 6000) + 1500 * normal(r));
    const c = catalog([metric('steps', { role: 'outcome', minEffect: 1000 })], { steps }, d);
    c.events = [{ date: d[97] ?? '', label: 'بداية برنامج' }];
    const { findings } = await run(c, d);
    const f = findings.find((x) => x.detector === 'changePoint');
    expect(f?.b).toBe('steps');
    expect(Math.abs((f?.params.date ? d.indexOf(String(f.params.date)) : 0) - 100)).toBeLessThanOrEqual(5);
    expect(f?.diff).toBeLessThan(-2000);
    expect(f?.params.event).toBe('بداية برنامج');
  });

  test('PR context: record days follow longer sleep', async () => {
    const r = mulberry32(26);
    const d = days(240);
    const sleep = d.map(() => 420 + 40 * normal(r));
    const pr = d.map((_, i) => (i % 2 === 0 ? ((sleep[i] ?? 0) > 440 ? 1 : r() < 0.15 ? 1 : 0) : null));
    const { findings } = await run(
      catalog(
        [metric('sleep', { role: 'driver' }), metric('pr', { role: 'outcome', kind: 'binary' })],
        { sleep, pr },
        d,
      ),
      d,
    );
    const f = findings.find((x) => x.detector === 'prContext');
    expect(f).toMatchObject({ a: 'sleep', b: 'pr', lag: 0 });
    expect(f?.diff).toBeGreaterThan(20);
  });

  test('trivial pairs are never tested', async () => {
    const r = mulberry32(27);
    const d = days(120);
    const kcal = d.map(() => 2500 + 300 * normal(r));
    const vsTarget = kcal.map((k) => k - 2500);
    const { tests } = await run(
      catalog(
        [metric('kcal', { family: 'kcal' }), metric('vsTarget', { family: 'kcal' })],
        { kcal, vsTarget },
        d,
      ),
      d,
    );
    expect(tests.some((t) => t.a !== undefined)).toBe(false);
  });
});

describe('ranking', () => {
  test('the same pair at several lags is reported once, the strongest', async () => {
    const r = mulberry32(28);
    const d = days(200);
    const x = d.map(() => normal(r));
    // y follows x on the same day and, more weakly, the next day.
    const y = d.map((_, i) => 0.7 * (x[i] ?? 0) + 0.3 * (x[i - 1] ?? 0) + 0.5 * normal(r));
    const { tests, findings } = await run(
      catalog([metric('x', { role: 'driver' }), metric('y', { role: 'outcome', detrended: true })], { x, y }, d),
      d,
    );
    expect(tests.filter((t) => t.detector === 'relationship')).toHaveLength(2);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.lag).toBe(0);
  });
});

describe('quiet on noise', () => {
  test('50 random datasets of 8 metrics: almost no findings', async () => {
    let findings = 0;
    let withFindings = 0;
    const datasets = Number(process.env.NOISE_DATASETS ?? 50);
    for (let k = 0; k < datasets; k++) {
      const r = mulberry32(500 + k);
      const d = days(90 + Math.floor(r() * 90));
      const defs = [
        metric('d1', { role: 'driver', thresholds: [-0.5, 0.5] }),
        metric('d2', { role: 'driver', streakBelow: -0.5 }),
        metric('d3', { role: 'driver' }),
        metric('o1', { role: 'outcome' }),
        metric('o2', { role: 'outcome', detrended: true }),
        metric('o3', { role: 'outcome' }),
        metric('b1', { role: 'both' }),
        metric('pr', { role: 'outcome', kind: 'binary' }),
      ];
      const values: Record<string, (number | null)[]> = {};
      for (const def of defs) {
        values[def.id] = d.map(() => (def.kind === 'binary' ? (r() < 0.3 ? 1 : 0) : r() < 0.1 ? null : normal(r)));
      }
      const result = await run(catalog(defs, values, d), d);
      findings += result.findings.length;
      if (result.findings.length > 0) withFindings++;
    }
    if (process.env.NOISE_DATASETS) console.log(`noise rate: ${withFindings}/${datasets} datasets, ${findings} findings`);
    // FDR q = 0.05 on pure noise: about 5% of runs show a chance finding (300 datasets measured
    // 15/300 = 5.0%, 16 findings; run with NOISE_DATASETS=300). Here 50 datasets: ~2.5 expected,
    // ≥ 7 would be a 1-in-70 fluke.
    expect(withFindings).toBeLessThanOrEqual(6);
    expect(findings / datasets).toBeLessThanOrEqual(0.16);
  });
});

describe('speed', () => {
  test('two years × 20 metrics takes seconds, not minutes', async () => {
    const r = mulberry32(31);
    const d = days(730);
    const defs: MetricDef[] = Array.from({ length: 20 }, (_, i) =>
      metric(`m${i}`, {
        role: i < 8 ? 'driver' : i < 16 ? 'outcome' : 'both',
        ...(i % 5 === 0 ? { thresholds: [-0.5, 0.5] as const } : {}),
        ...(i === 3 ? { streakBelow: -0.5 } : {}),
      }),
    );
    const values = Object.fromEntries(defs.map((def) => [def.id, d.map(() => normal(r))]));
    const started = Date.now();
    const result = await run(catalog(defs, values, d), d);
    const ms = Date.now() - started;
    console.log(`speed: ${result.tests.length} tests in ${ms} ms`);
    // About 1.5 s on its own; the room is for a busy machine running the other suites.
    expect(ms).toBeLessThan(15_000);
  });
});
