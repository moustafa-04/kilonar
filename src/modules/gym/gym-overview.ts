import { addDays, daysBetween, type IsoDate, startOfWeek } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadBodyProfile } from '@/core/modules/active-modules';
import { coreSettings } from '@/core/settings/core-settings';

import { muscleOf } from './catalog';
import { type ComparePeriod, comparePeriods, type PeriodComparison } from './logic/compare';
import { bodyWeightOn, comparableKg, type LevelResult, type Standard, standardFor, strengthLevel } from './logic/standards';
import {
  buildSessions,
  groupSeries,
  isRecord,
  type PersonalBest,
  personalBest,
  type ProgressCheck,
  progressCheck,
  type Session,
  type SetRow,
} from './logic/strength';
import { type VolumeRadar, volumeRadar } from './logic/landmarks';
import { type WeekVolume, weeklyVolume } from './logic/volume';
import type { Muscle } from './muscles';
import { listSetRows } from './repo/gym-repo';
import { type DumbbellLogging, gymSettings } from './settings';

/** One exercise in one kind of workout. */
export interface SeriesSummary {
  exercise: string;
  variant: string;
  muscle: Muscle;
  sessions: Session[];
  latest: Session;
  best: PersonalBest | null;
  check: ProgressCheck;
}

export interface ExerciseSummary {
  exercise: string;
  muscle: Muscle;
  lastDate: IsoDate;
  series: SeriesSummary[];
}

export interface GymOverview {
  hasData: boolean;
  /** Days from the first set in the log through today; 0 with none. */
  loggedDays: number;
  thisWeek: WeekVolume | null;
  /** The last 8 weeks including this one, oldest first. */
  weeks: WeekVolume[];
  /** Weekly sets per muscle against the volume landmarks: the last 7 days, and the average of the last 4 weeks. */
  volume: { week: VolumeRadar; month: VolumeRadar };
  /** Series whose all-time best was set in the last 30 days, newest first. */
  recentPrs: SeriesSummary[];
  /** Most recently trained first. */
  exercises: ExerciseSummary[];
  comparisons: Record<ComparePeriod, PeriodComparison>;
  /** Exercises trained in the last LEVEL_WINDOW_DAYS that have a standard, strongest level first. */
  levels: ExerciseLevel[];
  bodyWeightKg: number | null;
}

export interface ExerciseLevel {
  exercise: string;
  muscle: Muscle;
  /** Best e1RM over the window, across workouts, as logged. */
  e1rm: number;
  /** Two dumbbells logged as both together (what's shown and compared is then split per hand). */
  pairTotal: boolean;
  /** What the standard compares: per hand for dumbbells, however they're logged. */
  comparableE1rm: number;
  /** The set behind it, as logged. */
  top: { weightKg: number; reps: number } | null;
  date: IsoDate;
  standard: Standard;
  result: LevelResult;
  bodyWeightKg: number;
}

/** Levels use the best of the last 3 months, so one off day doesn't drop a level. */
const LEVEL_WINDOW_DAYS = 90;

/** The level of one exercise from its best e1RM since `from` (all time when null). */
export function exerciseLevel(
  series: readonly SeriesSummary[],
  from: IsoDate | null,
  bodyWeightKg: number | null,
  sex: 'male' | 'female',
  dumbbells: DumbbellLogging,
): ExerciseLevel | null {
  const first = series[0];
  if (!first || bodyWeightKg === null) return null;
  const standard = standardFor(first.exercise);
  if (!standard) return null;
  let best: Session | null = null;
  for (const s of series) {
    for (const session of s.sessions) {
      if (from !== null && session.date < from) continue;
      if (session.bestE1rm !== null && (!best || session.bestE1rm > (best.bestE1rm ?? 0))) best = session;
    }
  }
  if (!best?.bestE1rm) return null;
  const comparable = comparableKg(standard, best.bestE1rm, dumbbells);
  return {
    exercise: first.exercise,
    muscle: first.muscle,
    e1rm: best.bestE1rm,
    pairTotal: standard.pair && dumbbells === 'both',
    comparableE1rm: comparable,
    top: best.top,
    date: best.date,
    standard,
    result: strengthLevel(standard, comparable, bodyWeightKg, sex),
    bodyWeightKg,
  };
}

const RECENT_PR_DAYS = 30;

export function summarizeSeries(rows: readonly SetRow[], date: IsoDate): SeriesSummary[] {
  const summaries: SeriesSummary[] = [];
  for (const sessions of groupSeries(buildSessions(rows)).values()) {
    const latest = sessions.at(-1);
    if (!latest) continue;
    summaries.push({
      exercise: latest.exercise,
      variant: latest.variant,
      muscle: muscleOf(latest.exercise),
      sessions,
      latest,
      best: personalBest(sessions),
      check: progressCheck(sessions, date),
    });
  }
  return summaries;
}

export function groupByExercise(series: readonly SeriesSummary[]): ExerciseSummary[] {
  const byExercise = new Map<string, ExerciseSummary>();
  for (const s of series) {
    const entry = byExercise.get(s.exercise) ?? { exercise: s.exercise, muscle: s.muscle, lastDate: s.latest.date, series: [] };
    entry.series.push(s);
    if (s.latest.date > entry.lastDate) entry.lastDate = s.latest.date;
    byExercise.set(s.exercise, entry);
  }
  for (const entry of byExercise.values()) {
    entry.series.sort((a, b) => (a.latest.date > b.latest.date ? -1 : 1));
  }
  return [...byExercise.values()].sort((a, b) => (a.lastDate > b.lastDate ? -1 : a.lastDate < b.lastDate ? 1 : 0));
}

export async function loadGymOverview(db: Db, date: IsoDate): Promise<GymOverview> {
  const [rows, settings, core, body] = await Promise.all([
    listSetRows(db),
    gymSettings.load(db),
    coreSettings.load(db),
    loadBodyProfile(db),
  ]);
  const series = summarizeSeries(rows, date);
  const sessions = series.flatMap((s) => s.sessions);
  const weights = body?.weights ?? [];
  const bodyWeightKg = bodyWeightOn(weights, date);
  const exercises = groupByExercise(series);
  const levelsFrom = addDays(date, -(LEVEL_WINDOW_DAYS - 1));
  const thisWeekStart = startOfWeek(date, core.weekStartDay);
  const weeks = weeklyVolume(rows, core.weekStartDay, addDays(thisWeekStart, -7 * 7), date);

  return {
    hasData: rows.length > 0,
    loggedDays: rows.length > 0 ? daysBetween(rows.reduce((first, r) => (r.date < first ? r.date : first), date), date) + 1 : 0,
    thisWeek: weeks.at(-1) ?? null,
    weeks,
    volume: {
      week: volumeRadar(rows, addDays(date, -6), date),
      month: volumeRadar(rows, addDays(date, -27), date),
    },
    recentPrs: series
      .filter((s) => s.best && daysBetween(s.best.date, date) < RECENT_PR_DAYS && isRecord(s.sessions, s.best))
      .sort((a, b) => ((a.best?.date ?? '') > (b.best?.date ?? '') ? -1 : 1)),
    exercises,
    comparisons: {
      week: comparePeriods(rows, sessions, 'week', date, weights),
      month: comparePeriods(rows, sessions, 'month', date, weights),
      quarter: comparePeriods(rows, sessions, 'quarter', date, weights),
      year: comparePeriods(rows, sessions, 'year', date, weights),
    },
    levels: exercises
      .flatMap((e) => exerciseLevel(e.series, levelsFrom, bodyWeightKg, body?.sex ?? 'male', settings.dumbbells) ?? [])
      .sort((a, b) => b.result.score - a.result.score),
    bodyWeightKg,
  };
}

export interface ExerciseDetail {
  exercise: string;
  muscle: Muscle;
  series: SeriesSummary[];
  /** The latest sessions across workouts, newest first. */
  recent: Session[];
  /** From the last 3 months, else the all-time best (then `recent` is false). */
  level: (ExerciseLevel & { recent: boolean }) | null;
}

export async function loadExerciseDetail(db: Db, exercise: string, date: IsoDate): Promise<ExerciseDetail> {
  const [rows, body, { dumbbells }] = await Promise.all([listSetRows(db, { exercise }), loadBodyProfile(db), gymSettings.load(db)]);
  const series = summarizeSeries(rows, date).sort((a, b) => (a.variant < b.variant ? -1 : 1));
  const bodyWeightKg = bodyWeightOn(body?.weights ?? [], date);
  const sex = body?.sex ?? 'male';
  const recentLevel = exerciseLevel(series, addDays(date, -(LEVEL_WINDOW_DAYS - 1)), bodyWeightKg, sex, dumbbells);
  const allTimeLevel = recentLevel ? null : exerciseLevel(series, null, bodyWeightKg, sex, dumbbells);
  const recent = series
    .flatMap((s) => s.sessions)
    .sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : 0))
    .slice(0, 12);
  return {
    exercise,
    muscle: muscleOf(exercise),
    series,
    recent,
    level: recentLevel ? { ...recentLevel, recent: true } : allTimeLevel ? { ...allTimeLevel, recent: false } : null,
  };
}

/** The training of one day: its sessions. */
export async function loadDayWorkout(db: Db, date: IsoDate): Promise<Session[]> {
  const rows = (await listSetRows(db, { from: date })).filter((r) => r.date === date);
  return buildSessions(rows);
}
