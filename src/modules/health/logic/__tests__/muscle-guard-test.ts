import { addDays, type IsoDate } from '@/core/dates';

import type { Program } from '../../types';
import {
  cutStart,
  levelOf,
  muscleGuard,
  type StrengthSession,
  strengthChart,
  trackedSeries,
  unreliableStrengthDays,
} from '../muscle-guard';

const BENCH_MON = 'Bench Press (Barbell)|الاثنين';
const BENCH_THU = 'Bench Press (Barbell)|الخميس';
const START = '2027-02-01';
const NONE = new Set<IsoDate>();

const session = (series: string, date: IsoDate, e1rmKg: number, main = true): StrengthSession => ({ series, label: series, main, date, e1rmKg });

/** One session a week of a series from `firstDay` to `to`, its e1RM from `kg(date)`. */
function weekly(series: string, firstDay: string, to: string, kg: (date: string) => number): StrengthSession[] {
  const out: StrengthSession[] = [];
  for (let d = firstDay; d <= to; d = addDays(d, 7)) out.push(session(series, d, kg(d)));
  return out;
}
/** Bench on Monday at 100 through the bulk, then `cut` from the cut on. */
const bench = (cut: (date: string) => number) => weekly(BENCH_MON, '2027-01-04', '2027-03-15', (d) => (d < START ? 100 : cut(d)));

describe('which lifts, and how strong', () => {
  test('with nothing picked, the four main lifts trained on the most days since then', () => {
    const sessions = [
      ...['01-04', '01-11', '01-18', '01-25'].map((d) => session('bench', `2027-${d}`, 100)),
      ...['01-05', '01-12', '01-19'].map((d) => session('squat', `2027-${d}`, 140)),
      ...['01-06', '01-13'].map((d) => session('row', `2027-${d}`, 90)),
      session('press', '2027-01-07', 60),
      session('dip', '2027-01-08', 70),
      // Trained most of all, but no main lift; and one from long before.
      ...['01-04', '01-06', '01-08', '01-11', '01-13'].map((d) => session('curl', `2027-${d}`, 40, false)),
      ...['03-01', '03-08', '03-15', '03-22', '03-29'].map((d) => session('deadlift', `2026-${d}`, 160)),
    ];
    expect(trackedSeries(sessions, '2026-12-01', null)).toEqual(['bench', 'squat', 'row', 'dip']);
  });

  test('what is picked is followed as it is, even with nothing trained', () => {
    expect(trackedSeries([session('bench', '2027-01-04', 100)], '2026-12-01', ['curl'])).toEqual(['curl']);
    expect(trackedSeries([session('bench', '2027-01-04', 100)], '2026-12-01', [])).toEqual([]);
  });

  test('only sick and short-sleep days make a session unreliable', () => {
    const marks = new Map([
      ['2027-02-01', ['poorSleep' as const]],
      ['2027-02-02', ['sick' as const, 'salty' as const]],
      ['2027-02-03', ['bloated' as const]],
    ]);
    expect([...unreliableStrengthDays(marks)]).toEqual(['2027-02-01', '2027-02-02']);
  });

  test('the levels: more than 5% down, more than 8% down', () => {
    expect([levelOf(null), levelOf(-5), levelOf(-5.1), levelOf(-8), levelOf(-8.1), levelOf(3)]).toEqual(['noData', 'holding', 'warn', 'warn', 'strong', 'holding']);
  });
});

describe('the cut began when the bulk ended', () => {
  const p = (id: number, type: Program['type'], startDate: string): Program => ({
    id,
    name: `${id}`,
    type,
    startDate,
    endDate: null,
    startWeightKg: 76,
    rateMinPct: 0,
    rateMaxPct: 0,
    plannedWeeks: null,
    goalWeightKg: null,
    goalBfPct: null,
    notes: null,
  });
  const programs = [p(1, 'bulk', '2026-10-03'), p(2, 'cut', '2027-02-01'), p(3, 'cut', '2027-03-12'), p(4, 'maintain', '2027-04-23'), p(5, 'cut', '2027-05-07')];

  test('a soft cut, the cut after Eid, a trip and the week back are one cut', () => {
    expect(cutStart(programs, programs[2] ?? null)).toBe('2027-02-01');
    expect(cutStart(programs, programs[4] ?? null)).toBe('2027-02-01');
  });

  test('a long maintenance ends it: the next cut starts fresh', () => {
    const later = [p(1, 'cut', '2026-10-03'), p(2, 'maintain', '2026-12-01'), p(3, 'cut', '2027-03-01')];
    expect(cutStart(later, later[2] ?? null)).toBe('2027-03-01');
  });

  test('not in a cut: nothing to guard', () => {
    expect(cutStart(programs, programs[0] ?? null)).toBeNull();
    expect(cutStart(programs, programs[3] ?? null)).toBeNull();
    expect(cutStart(programs, null)).toBeNull();
  });
});

describe('strength in the cut against the bulk\'s last two weeks', () => {
  test('أ. down 6% over the last 3 sessions of the cut: the alert', () => {
    const g = muscleGuard(bench(() => 94), [BENCH_MON], START, '2027-03-15', NONE);
    expect(g.lifts).toEqual([
      { series: BENCH_MON, label: BENCH_MON, baselineKg: 100, nowKg: 94, pct: -6, cutSessions: 7 },
    ]);
    expect(g).toMatchObject({ pct: -6, level: 'warn', skipped: [], daysIn: 43 });
  });

  test('أ. the same 6% down, on days marked short of sleep: not counted, no alert', () => {
    const sessions = bench(() => 94);
    const badDays = new Set(sessions.filter((s) => s.date >= START).map((s) => s.date));
    const g = muscleGuard(sessions, [BENCH_MON], START, '2027-03-15', badDays);
    expect(g.level).not.toBe('warn');
    expect(g.level).not.toBe('strong');
    expect(g.skipped).toHaveLength(7);

    // One bad day among good ones: the mean of the last 3 counted sessions holds.
    const lastOnly = new Set(['2027-03-15']);
    const one = muscleGuard(bench((d) => (d === '2027-03-15' ? 94 : 100)), [BENCH_MON], START, '2027-03-15', lastOnly);
    expect(one).toMatchObject({ pct: 0, level: 'holding', skipped: ['2027-03-15'] });
  });

  test('more than 8% down: the stronger alert', () => {
    expect(muscleGuard(bench(() => 91), [BENCH_MON], START, '2027-03-15', NONE)).toMatchObject({ pct: -9, level: 'strong' });
  });

  test('one weak session early in the cut is averaged with the two before it', () => {
    // 100, 100, 85: a mean of 95, 5% down, not more.
    const g = muscleGuard(bench(() => 85), [BENCH_MON], START, START, NONE);
    expect(g.lifts[0]).toMatchObject({ nowKg: 95, pct: -5, cutSessions: 1 });
    expect(g.level).toBe('holding');
  });

  test('two benches on two machines: their mean decides', () => {
    const thu = weekly(BENCH_THU, '2027-01-07', '2027-03-15', (d) => (d < START ? 90 : 90 * 0.9));
    const g = muscleGuard([...bench(() => 100), ...thu], [BENCH_MON, BENCH_THU], START, '2027-03-15', NONE);
    expect(g.lifts.map((l) => l.pct)).toEqual([0, -10]);
    expect(g).toMatchObject({ pct: -5, level: 'holding' });
  });

  test("nothing trained before the cut: its own first 3 sessions stand for before, from the fourth on", () => {
    // 90 for three weeks, then 81.
    const cutOnly = weekly(BENCH_MON, START, '2027-03-15', (d) => (d < '2027-02-22' ? 90 : 81));
    const on = (date: string) => muscleGuard(cutOnly.filter((s) => s.date <= date), [BENCH_MON], START, date, NONE);
    expect(on('2027-02-15')).toMatchObject({ pct: null, level: 'noData' });
    // 90, 90, 81: a mean of 87.
    expect(on('2027-02-22')).toMatchObject({ pct: -3.3, level: 'holding' });
    expect(on('2027-03-15')).toMatchObject({ pct: -10, level: 'strong' });
  });
});

test('in a bulk: strength and weight as % from the window start', () => {
  const sessions = weekly(BENCH_MON, '2026-12-07', '2027-01-25', (d) => (d < '2027-01-01' ? 100 : 106));
  const weights = [
    { date: '2026-12-07', kg: 75 },
    { date: '2027-01-25', kg: 76.5 },
  ];
  const c = strengthChart(sessions, [BENCH_MON], weights, '2026-12-07', '2027-01-25', NONE);
  expect(c.strength[0]).toEqual({ date: '2026-12-07', pct: 0 });
  expect(c.strength.at(-1)).toEqual({ date: '2027-01-25', pct: 6 });
  expect(c.weight).toEqual([
    { date: '2026-12-07', pct: 0 },
    { date: '2027-01-25', pct: 2 },
  ]);
});

test('the bulk chart: two lifts on different days make one line, not a zigzag between them', () => {
  const sessions: StrengthSession[] = [
    session(BENCH_MON, '2027-01-04', 100),
    session(BENCH_MON, '2027-01-11', 120),
    session(BENCH_THU, '2027-01-07', 80),
    session(BENCH_THU, '2027-01-14', 80),
  ];
  const c = strengthChart(sessions, [BENCH_MON, BENCH_THU], [], '2027-01-01', '2027-01-31', NONE);
  // Monday's 3-session mean goes up 10%, Thursday's stays: 5% for the two together, and it stays there.
  expect(c.strength).toEqual([
    { date: '2027-01-04', pct: 0 },
    { date: '2027-01-07', pct: 0 },
    { date: '2027-01-11', pct: 5 },
    { date: '2027-01-14', pct: 5 },
  ]);
});
