import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadTrainingSignals } from '@/core/modules/active-modules';
import type { MetricDef, MetricEvent, MetricGroup } from '@/core/modules/types';

import { type RecoveryInput, recoveryScore } from './logic/recovery';
import { computeTrend } from './logic/trend';
import { listDigestion } from './repo/digestion-repo';
import { listPrograms } from './repo/programs-repo';
import { healthSettings } from './settings';
import { healthText } from './strings';
import { metricWords } from './strings/metrics';
import { ACTIVITY_DAY, DAILY_KNOWN, WEEKLY_CHECKINS } from './tables';

const DEFS: MetricDef[] = [
  {
    id: 'weight.residual',
    ...metricWords['weight.residual'],
    area: 'body',
    direction: 'neutral',
    kind: 'continuous',
    role: 'outcome',
    minEffect: 0.2,
    family: 'weight',
    detrended: true,
    // The trend lags behind a steady loss or gain, so every new program shifts this one.
    changePoint: false,
    signed: true,
    decimals: 1,
  },
  {
    id: 'weight.change',
    ...metricWords['weight.change'],
    area: 'body',
    direction: 'neutral',
    kind: 'continuous',
    role: 'outcome',
    minEffect: 0.2,
    family: 'weight',
    detrended: true,
    weekday: false,
    changePoint: false,
    signed: true,
    decimals: 1,
  },
  {
    id: 'nutrition.kcal',
    ...metricWords['nutrition.kcal'],
    area: 'nutrition',
    direction: 'neutral',
    kind: 'continuous',
    role: 'driver',
    minEffect: 150,
    family: 'nutrition.kcal',
    maxLag: 2,
    decimals: 0,
  },
  {
    id: 'nutrition.vsTarget',
    ...metricWords['nutrition.vsTarget'],
    area: 'nutrition',
    direction: 'neutral',
    kind: 'continuous',
    role: 'driver',
    minEffect: 150,
    family: 'nutrition.kcal',
    thresholds: [0],
    detrended: true,
    weekday: false,
    signed: true,
    maxLag: 2,
    decimals: 0,
  },
  {
    id: 'nutrition.protein',
    ...metricWords['nutrition.protein'],
    area: 'nutrition',
    direction: 'neutral',
    kind: 'continuous',
    role: 'driver',
    minEffect: 20,
    family: 'nutrition.protein',
    maxLag: 2,
    decimals: 0,
  },
  {
    id: 'nutrition.carbs',
    ...metricWords['nutrition.carbs'],
    area: 'nutrition',
    direction: 'neutral',
    kind: 'continuous',
    role: 'driver',
    minEffect: 40,
    family: 'nutrition.carbs',
    maxLag: 2,
    decimals: 0,
  },
  {
    id: 'nutrition.fat',
    ...metricWords['nutrition.fat'],
    area: 'nutrition',
    direction: 'neutral',
    kind: 'continuous',
    role: 'driver',
    minEffect: 15,
    family: 'nutrition.fat',
    maxLag: 2,
    decimals: 0,
  },
  {
    id: 'digestion.bloat',
    ...metricWords['digestion.bloat'],
    area: 'body',
    direction: 'lower',
    kind: 'continuous',
    role: 'both',
    minEffect: 0.5,
    family: 'digestion.bloat',
    decimals: 1,
  },
  {
    id: 'digestion.bowel',
    ...metricWords['digestion.bowel'],
    area: 'body',
    direction: 'neutral',
    kind: 'binary',
    role: 'driver',
    minEffect: 1,
    family: 'digestion.bowel',
    decimals: 0,
  },
  {
    id: 'sleep.minutes',
    ...metricWords['sleep.minutes'],
    area: 'sleep',
    direction: 'higher',
    kind: 'continuous',
    role: 'both',
    minEffect: 20,
    family: 'sleep.duration',
    thresholds: [360, 420],
    streakBelow: 390,
    display: 'duration',
    decimals: 0,
  },
  {
    id: 'sleep.bedtime',
    ...metricWords['sleep.bedtime'],
    area: 'sleep',
    direction: 'lower',
    kind: 'continuous',
    role: 'both',
    minEffect: 30,
    family: 'sleep.timing',
    // A later bedtime shortening that same night is obvious.
    blocks: ['sleep.duration'],
    display: 'clockFrom18',
    decimals: 0,
  },
  {
    id: 'sleep.wake',
    ...metricWords['sleep.wake'],
    area: 'sleep',
    direction: 'neutral',
    kind: 'continuous',
    role: 'both',
    minEffect: 30,
    family: 'sleep.timing',
    blocks: ['sleep.duration'],
    display: 'clock',
    decimals: 0,
  },
  {
    id: 'hr.resting',
    ...metricWords['hr.resting'],
    area: 'sleep',
    direction: 'lower',
    kind: 'continuous',
    role: 'outcome',
    minEffect: 2,
    family: 'hr.resting',
    decimals: 0,
  },
  {
    id: 'recovery.score',
    ...metricWords['recovery.score'],
    area: 'sleep',
    direction: 'higher',
    kind: 'continuous',
    role: 'outcome',
    minEffect: 8,
    family: 'recovery',
    // Built from last night's sleep, resting HR and the week's lifts.
    blocks: ['sleep.duration', 'hr.resting', 'training.performance'],
    decimals: 0,
  },
  {
    id: 'activity.steps',
    ...metricWords['activity.steps'],
    area: 'activity',
    direction: 'higher',
    kind: 'continuous',
    role: 'both',
    minEffect: 1000,
    family: 'activity.steps',
    thresholds: [5000, 10000],
    // Walking to and around the gym is part of a training day.
    blocks: ['training.volume'],
    display: 'count',
    decimals: 0,
  },
];

/** Minutes after 18:00 local, so a 23:30 or 01:00 bedtime both sort naturally (330, 420). */
function minutesAfterSix(instant: string): number {
  const d = new Date(instant);
  return (((d.getHours() - 18 + 24) % 24) * 60 + d.getMinutes()) % (24 * 60);
}

function minutesOfDay(instant: string): number {
  const d = new Date(instant);
  return d.getHours() * 60 + d.getMinutes();
}

async function loadValues(db: Db, from: IsoDate, to: IsoDate): Promise<Map<string, Map<IsoDate, number>>> {
  const [log, activity, checkins, settings, signals, digestion] = await Promise.all([
    db.all<{ date: string; weight_kg: number | null; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }>(
      `SELECT date, weight_kg, kcal, protein_g, carbs_g, fat_g FROM ${DAILY_KNOWN} WHERE date <= ? ORDER BY date`,
      [to],
    ),
    db.all<{ date: string; steps: number | null; sleep_min: number | null; sleep_start: string | null; sleep_end: string | null; resting_hr: number | null }>(
      `SELECT date, steps, sleep_min, sleep_start, sleep_end, resting_hr FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`,
      [addDays(from, -37), to],
    ),
    db.all<{ week_start: string; kcal_target: number | null }>(
      `SELECT week_start, kcal_target FROM ${WEEKLY_CHECKINS} WHERE kcal_target IS NOT NULL ORDER BY week_start`,
    ),
    healthSettings.load(db),
    loadTrainingSignals(db, addDays(from, -37), to),
    listDigestion(db),
  ]);

  const out = new Map<string, Map<IsoDate, number>>(DEFS.map((d) => [d.id, new Map()]));
  const set = (id: string, date: IsoDate, value: number | null | undefined) => {
    if (value === null || value === undefined || !Number.isFinite(value) || date < from || date > to) return;
    out.get(id)?.set(date, value);
  };

  // Body: today's weight against its own trend, and the change since the previous morning.
  const weighIns = log.flatMap((r) => (r.weight_kg === null ? [] : [{ date: r.date, weightKg: r.weight_kg }]));
  const trend = new Map(computeTrend(weighIns, settings.trendAlpha, to).map((p) => [p.date, p.trendKg]));
  const byDate = new Map(weighIns.map((w) => [w.date, w.weightKg]));
  for (const w of weighIns) {
    const t = trend.get(w.date);
    if (t !== undefined) set('weight.residual', w.date, w.weightKg - t);
    const previous = byDate.get(addDays(w.date, -1));
    if (previous !== undefined) set('weight.change', w.date, w.weightKg - previous);
  }

  // Nutrition, and calories against the week's target.
  for (const r of log) {
    set('nutrition.kcal', r.date, r.kcal);
    set('nutrition.protein', r.date, r.protein_g);
    set('nutrition.carbs', r.date, r.carbs_g);
    set('nutrition.fat', r.date, r.fat_g);
    if (r.kcal !== null) {
      const target = checkins.filter((c) => c.week_start <= r.date).at(-1)?.kcal_target ?? null;
      if (target !== null) set('nutrition.vsTarget', r.date, r.kcal - target);
    }
  }

  // The belly: only days with an answer; an unanswered day is unknown, not a "no".
  for (const d of digestion) {
    set('digestion.bloat', d.date, d.bloat);
    set('digestion.bowel', d.date, d.bowel === null ? null : Number(d.bowel));
  }

  // Sleep, resting heart rate, steps and the recovery score built from them.
  const recovery: RecoveryInput[] = [];
  const perf = new Map(signals.map((s) => [s.date, s.index]));
  for (const a of activity) {
    set('activity.steps', a.date, a.steps);
    set('sleep.minutes', a.date, a.sleep_min);
    if (a.sleep_start) set('sleep.bedtime', a.date, minutesAfterSix(a.sleep_start));
    if (a.sleep_end) set('sleep.wake', a.date, minutesOfDay(a.sleep_end));
    set('hr.resting', a.date, a.resting_hr);
    recovery.push({ date: a.date, sleepMin: a.sleep_min, restingHr: a.resting_hr, perf: perf.get(a.date) ?? null });
  }
  for (const a of activity) {
    if (a.date >= from) set('recovery.score', a.date, recoveryScore(recovery, a.date).score);
  }
  return out;
}

async function loadEvents(db: Db, from: IsoDate, to: IsoDate): Promise<MetricEvent[]> {
  return (await listPrograms(db))
    .filter((p) => p.startDate >= from && p.startDate <= to)
    .map((p) => ({ date: p.startDate, label: healthText.program.startOf[p.type] }));
}

export const healthMetrics: MetricGroup = { metrics: DEFS, load: loadValues, events: loadEvents };
