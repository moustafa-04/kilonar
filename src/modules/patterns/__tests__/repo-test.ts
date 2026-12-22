import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { setActiveModules } from '@/core/modules/active-modules';
import type { AppModule, MetricDef } from '@/core/modules/types';
import { setFeature } from '@/core/settings/core-settings';
import { createTestDb } from '@/test-utils/node-db';

import { loadCarbSignal } from '../carb-overview';
import { patternsMonthlyReport } from '../monthly-report';
import { loadDiscoveries } from '../overview';
import { nothingFound, renderFinding } from '../render';
import { listFindings, metricDefs, noveltyStatus, runAndSave, saveVote } from '../repo';
import { patternMigrations } from '../migrations';
import { mulberry32 } from '../stats';
import type { Finding } from '../types';

function normal(random: () => number): number {
  const u = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

const sleepDef: MetricDef = {
  id: 'sleep.minutes',
  label: 'مدة النوم',
  unit: 'دقيقة',
  area: 'sleep',
  direction: 'higher',
  kind: 'continuous',
  role: 'driver',
  minEffect: 20,
  family: 'sleep',
  thresholds: [360, 420],
  display: 'duration',
  agreement: 'feminine',
  decimals: 0,
};
const perfDef: MetricDef = {
  id: 'training.performance',
  label: 'أداؤك في التمرين',
  unit: '%',
  area: 'training',
  direction: 'higher',
  kind: 'continuous',
  role: 'outcome',
  minEffect: 1.5,
  family: 'perf',
  detrended: true,
  decimals: 1,
};

/** 160 days ending yesterday where short nights lower the next morning's performance. */
function fakeModule(now: Date): AppModule {
  const r = mulberry32(5);
  const end = addDays(now.toISOString().slice(0, 10), -1);
  const days = Array.from({ length: 160 }, (_, i) => addDays(end, i - 159));
  const sleep = new Map(days.map((d) => [d, 300 + r() * 220]));
  const perf = new Map(days.map((d) => [d, ((sleep.get(d) ?? 400) < 360 ? -3 : 0) + 1.5 * normal(r)]));
  return {
    id: 'fake',
    title: 'fake',
    migrations: [],
    metrics: [
      {
        metrics: [sleepDef, perfDef],
        load: async () =>
          new Map([
            ['sleep.minutes', sleep],
            ['training.performance', perf],
          ]),
      },
    ],
  };
}

describe('patterns storage', () => {
  let db: ReturnType<typeof createTestDb>;
  const now = new Date('2026-10-25T09:00:00Z');
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'patterns', migrations: patternMigrations }]);
    setActiveModules([fakeModule(now)]);
  });
  afterEach(() => {
    db.close();
    setActiveModules([]);
  });

  test('a run is stored with its findings; a second search the same week is still news', async () => {
    const run = await runAndSave(db, now);
    expect(run.findings).toBeGreaterThan(0);
    expect(run.newFindings).toBe(run.findings);

    const again = await runAndSave(db, new Date('2026-10-26T09:00:00Z'));
    const overview = await loadDiscoveries(db);
    expect(overview.run?.id).toBe(again.id);
    expect(overview.thisWeek.length).toBeGreaterThan(0);
    expect(overview.findings.every((f) => f.status === 'new')).toBe(true);
  });

  test('two weeks later the same finding is a repeat and drops out of "this week"', async () => {
    await runAndSave(db, now);
    await runAndSave(db, new Date('2026-11-08T09:00:00Z'));
    const overview = await loadDiscoveries(db);
    expect(overview.findings.length).toBeGreaterThan(0);
    expect(overview.findings.every((f) => f.status === 'repeat')).toBe(true);
    expect(overview.thisWeek).toHaveLength(0);
  });

  test('👎 hides a finding (and similar ones); voting again clears it', async () => {
    const run = await runAndSave(db, now);
    const [first] = await listFindings(db, run.id);
    if (!first) throw new Error('no finding');
    await saveVote(db, first.similarity, 'wrong');
    expect((await listFindings(db, run.id)).some((f) => f.similarity === first.similarity)).toBe(false);
    await saveVote(db, first.similarity, null);
    expect((await listFindings(db, run.id)).some((f) => f.similarity === first.similarity)).toBe(true);
  });

  test('the monthly report lists the searches and strongest findings as sentences', async () => {
    await runAndSave(db, now);
    const section = await patternsMonthlyReport(db, '2026-10-01', '2026-10-31');
    expect(section?.items[0]?.value).toBe('1');
    expect(section?.lists?.[0]?.entries[0]).toContain('مدة النوم');
    expect(await patternsMonthlyReport(db, '2026-09-01', '2026-09-30')).toBeNull();
  });

  test('carbs against training is for those who train: nothing about it with the gym turned off', async () => {
    expect(await loadCarbSignal(db, '2026-10-25')).toEqual({ ok: false, sessions: 0 });
    await setFeature(db, 'gym', false);
    expect(await loadCarbSignal(db, '2026-10-25')).toBeNull();
  });

  test('a search over too few days says what it waits for, not that it looked everywhere', async () => {
    await db.run('DELETE FROM pattern_findings');
    setActiveModules([]);
    const run = await runAndSave(db, new Date('2026-10-31T10:00:00Z'));
    expect(run.tests).toBe(0);
    expect(nothingFound(run)).toContain('20 يوماً على الأقل');
    expect(nothingFound({ tests: 40 })).toContain('لم يجد بعد نمطاً');
  });

  test('novelty: notably stronger or weaker is news again', () => {
    expect(noveltyStatus(undefined, 0.4)).toBe('new');
    expect(noveltyStatus(0.4, 0.45)).toBe('repeat');
    expect(noveltyStatus(0.4, 0.65)).toBe('stronger');
    expect(noveltyStatus(0.6, 0.3)).toBe('weaker');
  });

  test('the stored finding reads as a sentence', async () => {
    const run = await runAndSave(db, now);
    const findings = await listFindings(db, run.id);
    const threshold = findings.find((f) => f.detector === 'threshold');
    const rendered = threshold ? renderFinding(threshold, metricDefs()) : null;
    expect(rendered?.sentence).toContain('عندما تكون مدة النوم أقل من 6 س');
    expect(rendered?.sentence).toContain('يكون أداؤك في التمرين');
    expect(rendered?.sentence).toContain('أقل بـ');
    expect(rendered?.basis).toMatch(/^استناداً إلى \d+ يوماً$/);
  });
});

describe('sentences', () => {
  // A date in the running year is written without it.
  beforeAll(() => jest.useFakeTimers({ now: new Date('2026-11-01T12:00:00') }));
  afterAll(() => jest.useRealTimers());

  const defs = new Map([
    [sleepDef.id, sleepDef],
    [perfDef.id, perfDef],
  ]);
  const base: Finding = {
    key: 'k',
    detector: 'weekday',
    b: 'training.performance',
    lag: 0,
    n: 64,
    p: 0.001,
    q: 0.01,
    score: 0.5,
    effect: 0.4,
    diff: -2.4,
    groups: [
      { id: '4', mean: -2, n: 30 },
      { id: '1', mean: 0.5, n: 34 },
    ],
    stable: true,
    from: '2026-01-01',
    to: '2026-10-01',
    params: { weekday: 4 },
  };

  test('weekday', () => {
    expect(renderFinding(base, defs)?.sentence).toBe('يكون أداؤك في التمرين يوم الخميس أقل بـ 2.4% عادةً من بقية أيام الأسبوع.');
  });

  test('change point with an event', () => {
    const f: Finding = {
      ...base,
      detector: 'changePoint',
      b: 'sleep.minutes',
      diff: -40,
      groups: [
        { id: 'before', mean: 450, n: 40 },
        { id: 'after', mean: 410, n: 40 },
      ],
      params: { date: '2026-10-03', pct: -8.9, event: 'بداية برنامج التضخيم', eventDate: '2026-10-03' },
    };
    expect(renderFinding(f, defs)?.sentence).toBe(
      'منذ نحو 3 تشرين الأول صارت مدة النوم أقصر بـ 40 د (9%): من 7 س 30 د إلى 6 س 50 د في المتوسط، وتزامن ذلك مع بداية برنامج التضخيم في 3 تشرين الأول.',
    );
  });

  test('relationship at lag 1', () => {
    const f: Finding = { ...base, detector: 'relationship', a: 'sleep.minutes', lag: 1, diff: 2.1, params: { rho: 0.3 } };
    expect(renderFinding(f, defs)?.sentence).toBe(
      'عندما تكون مدة النوم أطول من معتادك، يكون أداؤك في التمرين في اليوم التالي أعلى بـ 2.1% عادةً مقارنةً بالأيام التي تكون فيها أقصر.',
    );
  });
});
