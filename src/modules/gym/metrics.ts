import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import type { MetricDef, MetricEvent, MetricGroup } from '@/core/modules/types';

import { dailyPerformance } from './logic/performance';
import { buildSessions, groupSeries, MIN_SESSIONS_BEFORE_PR, variantOf } from './logic/strength';
import { listSetRows, listWorkoutWindows, loadKnownThrough } from './repo/gym-repo';
import { gymText } from './strings';
import { metricWords } from './strings/metrics';
import { GYM_WORKOUTS } from './tables';

const DEFS: MetricDef[] = [
  {
    id: 'training.trained',
    ...metricWords['training.trained'],
    area: 'training',
    direction: 'neutral',
    kind: 'binary',
    role: 'driver',
    minEffect: 1,
    family: 'training.volume',
    decimals: 0,
  },
  {
    id: 'training.performance',
    ...metricWords['training.performance'],
    area: 'training',
    direction: 'higher',
    kind: 'continuous',
    role: 'outcome',
    minEffect: 1.5,
    family: 'training.performance',
    // Already "% of your best in the previous 4 weeks".
    detrended: true,
    decimals: 1,
  },
  {
    id: 'training.sets',
    ...metricWords['training.sets'],
    area: 'training',
    direction: 'neutral',
    kind: 'continuous',
    role: 'outcome',
    minEffect: 3,
    family: 'training.volume',
    // Different workouts on different days.
    weekday: false,
    display: 'count',
    decimals: 0,
  },
  {
    id: 'training.duration',
    ...metricWords['training.duration'],
    area: 'training',
    direction: 'neutral',
    kind: 'continuous',
    role: 'outcome',
    minEffect: 10,
    family: 'training.volume',
    weekday: false,
    display: 'duration',
    decimals: 0,
  },
  {
    id: 'training.startHour',
    ...metricWords['training.startHour'],
    area: 'training',
    direction: 'neutral',
    kind: 'continuous',
    role: 'driver',
    minEffect: 1,
    family: 'training.timing',
    display: 'hourOfDay',
    decimals: 1,
  },
  {
    id: 'training.restDays',
    ...metricWords['training.restDays'],
    area: 'training',
    direction: 'neutral',
    kind: 'continuous',
    role: 'driver',
    minEffect: 1,
    family: 'training.rest',
    // 0 rest days (back-to-back) vs 2 or more.
    thresholds: [1, 2],
    // Set by the weekly schedule (Monday follows the weekend).
    weekday: false,
    display: 'days',
    decimals: 0,
  },
  {
    id: 'training.pr',
    ...metricWords['training.pr'],
    area: 'training',
    direction: 'higher',
    kind: 'binary',
    role: 'outcome',
    minEffect: 1,
    family: 'training.pr',
    blocks: ['training.performance'],
    decimals: 0,
  },
];

/** The local hour of an ISO instant as a decimal (18:30 → 18.5). */
const hourOf = (instant: string) => {
  const d = new Date(instant);
  return d.getHours() + d.getMinutes() / 60;
};

async function loadValues(db: Db, from: IsoDate, to: IsoDate): Promise<Map<string, Map<IsoDate, number>>> {
  const [rows, workouts, windows, knownThrough] = await Promise.all([
    listSetRows(db),
    db.all<{ date: string }>(`SELECT DISTINCT date FROM ${GYM_WORKOUTS} ORDER BY date`),
    listWorkoutWindows(db, '0000-01-01', to),
    loadKnownThrough(db, to),
  ]);
  const out = new Map<string, Map<IsoDate, number>>(DEFS.map((d) => [d.id, new Map()]));
  const set = (id: string, date: IsoDate, value: number | null) => {
    if (value === null || !Number.isFinite(value) || date < from || date > to) return;
    out.get(id)?.set(date, value);
  };
  if (workouts.length === 0) return out;

  // Trained or not, from the first workout to the last day the log is known for.
  const days = workouts.map((w) => w.date);
  const trainingDays = new Set(days);
  const known = knownThrough ?? days.at(-1) ?? to;
  for (let d = days[0] ?? from; d <= known && d <= to; d = addDays(d, 1)) set('training.trained', d, trainingDays.has(d) ? 1 : 0);

  // Per training day: start hour, duration (both only from workouts with a real length: one written down
  // afterwards says nothing about when), rest days before.
  const minutes = new Map<IsoDate, number>();
  const start = new Map<IsoDate, number>();
  for (const w of windows) {
    if (!start.has(w.date)) start.set(w.date, hourOf(w.start));
    minutes.set(w.date, (minutes.get(w.date) ?? 0) + (Date.parse(w.end) - Date.parse(w.start)) / 60_000);
  }
  days.forEach((d, i) => {
    set('training.startHour', d, start.get(d) ?? null);
    set('training.duration', d, minutes.get(d) ?? null);
    const previous = days[i - 1];
    if (previous) set('training.restDays', d, daysBetween(previous, d) - 1);
  });

  // Sets, performance vs the previous 4 weeks, and record days.
  const sessions = buildSessions(rows);
  const sets = new Map<IsoDate, number>();
  for (const s of sessions) sets.set(s.date, (sets.get(s.date) ?? 0) + s.sets);
  for (const [d, n] of sets) set('training.sets', d, n);
  for (const p of dailyPerformance(sessions, from, to)) set('training.performance', p.date, (p.index - 1) * 100);

  const prDays = new Set<IsoDate>();
  for (const series of groupSeries(sessions).values()) {
    let best = 0;
    series.forEach((s, i) => {
      if (s.bestE1rm === null) return;
      if (i >= MIN_SESSIONS_BEFORE_PR && s.bestE1rm > best + 1e-9) prDays.add(s.date);
      best = Math.max(best, s.bestE1rm);
    });
  }
  for (const d of days) set('training.pr', d, prDays.has(d) ? 1 : 0);
  return out;
}

/** The first workout under each name: "something new started here". */
async function loadEvents(db: Db, from: IsoDate, to: IsoDate): Promise<MetricEvent[]> {
  const rows = await db.all<{ title: string; date: string }>(
    `SELECT title, MIN(date) AS date FROM ${GYM_WORKOUTS} GROUP BY title`,
  );
  return rows
    .filter((r) => variantOf(r.title) !== '' && r.date >= from && r.date <= to)
    .map((r) => ({ date: r.date, label: gymText.firstOf(variantOf(r.title)) }));
}

export const gymMetrics: MetricGroup = { metrics: DEFS, load: loadValues, events: loadEvents };
