import { addDays, daysBetween, type IsoDate, startOfWeek, type Weekday } from '@/core/dates';

import { isWorkingSet, type SetRow } from './strength';

/** The road to a weight on one exercise: every number behind it, in one place. */
export const GOAL_RULES = {
  /** Longer sets say little about a single. */
  maxReps: 10,
  /** The forecast's line runs through the last this-many weeks… */
  trendWeeks: 12,
  /** …and needs this many of them with the exercise in. */
  minWeeks: 6,
  /** Away from it for longer than this: the line says nothing about now. */
  staleDays: 21,
  /** A forecast further off than this is no forecast. */
  maxForecastWeeks: 78,
  changeWeeks: 8,
  /** The chart reaches this far back. */
  chartWeeks: 26,
  /** In a cut: the best of the last 2 weeks before it, or of the last 6 when those had none, or of its own first 2. */
  baselineDays: 14,
  baselineFallbackDays: 42,
} as const;

/** One-rep max from a set: the mean of Epley and Brzycki; a single is the weight itself. */
export function estimateMax(weightKg: number, reps: number): number {
  if (reps === 1) return weightKg;
  const epley = weightKg * (1 + reps / 30);
  const brzycki = (weightKg * 36) / (37 - reps);
  return (epley + brzycki) / 2;
}

export interface GoalSet {
  date: IsoDate;
  weightKg: number;
  reps: number;
}

/** The exercise's working sets of 1 to 10 reps, nothing else. */
export function goalSets(rows: readonly SetRow[], exercise: string): GoalSet[] {
  return rows.flatMap((r) => {
    if (r.exercise !== exercise || !isWorkingSet(r) || r.weightKg === null || r.reps === null) return [];
    if (r.weightKg <= 0 || r.reps < 1 || r.reps > GOAL_RULES.maxReps) return [];
    return [{ date: r.date, weightKg: r.weightKg, reps: r.reps }];
  });
}

export interface GoalWeek {
  weekStart: IsoDate;
  /** The week's best set by estimated max: heavy and light days share a week, so only the best counts. */
  best: GoalSet;
  e1rm: number;
  /** The heaviest weight actually lifted that week. */
  heaviestKg: number;
}

const heavier = (a: GoalSet, b: GoalSet) => (b.weightKg > a.weightKg || (b.weightKg === a.weightKg && b.reps > a.reps) ? b : a);

/** The best set of each week that has any, oldest first. */
export function bestWeeks(sets: readonly GoalSet[], weekStartDay: Weekday): GoalWeek[] {
  const weeks = new Map<IsoDate, GoalWeek>();
  for (const s of sets) {
    const weekStart = startOfWeek(s.date, weekStartDay);
    const e1rm = estimateMax(s.weightKg, s.reps);
    const week = weeks.get(weekStart);
    if (!week) {
      weeks.set(weekStart, { weekStart, best: s, e1rm, heaviestKg: s.weightKg });
      continue;
    }
    if (e1rm > week.e1rm) {
      week.best = s;
      week.e1rm = e1rm;
    }
    week.heaviestKg = Math.max(week.heaviestKg, s.weightKg);
  }
  return [...weeks.values()].sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
}

/** Half-width of an 80% interval in standard errors (Student's t), by degrees of freedom. */
const T80 = [Infinity, 3.078, 1.886, 1.638, 1.533, 1.476, 1.44, 1.415, 1.397, 1.383, 1.372];

export interface GoalTrend {
  /** Kilograms a week, and the 80% range the data leaves it. */
  perWeek: number;
  low: number;
  high: number;
  /** The line's height at its first and last week. */
  from: { date: IsoDate; kg: number };
  to: { date: IsoDate; kg: number };
  weeks: number;
}

/** A straight line through the weekly bests; null under 3 weeks. */
export function goalTrend(weeks: readonly GoalWeek[]): GoalTrend | null {
  const first = weeks[0];
  const last = weeks.at(-1);
  if (!first || !last || weeks.length < 3) return null;
  const points = weeks.map((w) => ({ x: daysBetween(last.weekStart, w.weekStart) / 7, y: w.e1rm }));
  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  const spread = points.reduce((s, p) => s + (p.x - meanX) ** 2, 0);
  const slope = points.reduce((s, p) => s + (p.x - meanX) * (p.y - meanY), 0) / spread;
  const at = (x: number) => meanY + slope * (x - meanX);
  const residual = points.reduce((s, p) => s + (p.y - at(p.x)) ** 2, 0);
  const margin = (T80[Math.min(n - 2, T80.length - 1)] ?? 0) * Math.sqrt(residual / (n - 2) / spread);
  return {
    perWeek: slope,
    low: slope - margin,
    high: slope + margin,
    from: { date: first.weekStart, kg: at(points[0]?.x ?? 0) },
    to: { date: last.weekStart, kg: at(0) },
    weeks: n,
  };
}

/** Why there is no arrival to give. */
export type NoForecast = 'fewWeeks' | 'flat' | 'stale';

export type GoalForecast =
  /** Lifted, or only by the estimate so far. */
  | { kind: 'reached'; lifted: boolean }
  /** Between these two dates if the pace of the last weeks holds. */
  | { kind: 'range'; from: IsoDate; to: IsoDate; perWeek: number }
  | { kind: 'none'; reason: NoForecast; weeks: number };

/**
 * When the line reaches the goal: at the fastest and the slowest pace the last
 * weeks allow (80%), never one date. Nothing under 6 weeks with the exercise,
 * when the slowest pace isn't clearly upward, or after three weeks away.
 */
export function goalForecast(weeks: readonly GoalWeek[], date: IsoDate, goalKg: number): GoalForecast {
  const last = weeks.at(-1);
  const recent = weeks.filter((w) => w.weekStart > addDays(date, -GOAL_RULES.trendWeeks * 7));
  if (weeks.some((w) => w.heaviestKg >= goalKg)) return { kind: 'reached', lifted: true };
  if (last && daysBetween(last.best.date, date) > GOAL_RULES.staleDays) return { kind: 'none', reason: 'stale', weeks: recent.length };
  const trend = recent.length >= GOAL_RULES.minWeeks ? goalTrend(recent) : null;
  if (!last || !trend) return { kind: 'none', reason: 'fewWeeks', weeks: recent.length };
  const left = goalKg - trend.to.kg;
  if (left <= 0) return { kind: 'reached', lifted: false };
  if (trend.low <= 0 || left / trend.low > GOAL_RULES.maxForecastWeeks) return { kind: 'none', reason: 'flat', weeks: recent.length };
  // No earlier than today: the goal hasn't been reached yet.
  const on = (perWeek: number) => {
    const arrival = addDays(last.best.date, Math.ceil((left / perWeek) * 7));
    return arrival > date ? arrival : addDays(date, 1);
  };
  return { kind: 'range', from: on(trend.high), to: on(trend.low), perWeek: trend.perWeek };
}

export interface StrengthKeep {
  cutStart: IsoDate;
  /** The best week of the last ones before the cut; of the cut's own first two weeks when the log starts with it. */
  baselineKg: number | null;
  /** The baseline is the cut's own first weeks. */
  fromStart: boolean;
  nowKg: number | null;
  /** Now against the baseline, %; 100 is all of it kept. */
  keptPct: number | null;
  /** What the comparison is missing: the exercise since the cut began, the end of its first two weeks, or anything from before or then. */
  missing: 'current' | 'firstWeeks' | 'baseline' | null;
}

/** In a cut the question is what's kept, not what's reached: now against just before the cut. */
export function strengthKeep(weeks: readonly GoalWeek[], cutStart: IsoDate, current: GoalWeek | null, date: IsoDate): StrengthKeep {
  const before = weeks.filter((w) => w.best.date < cutStart);
  const within = (days: number) => before.filter((w) => w.best.date >= addDays(cutStart, -days));
  const close = within(GOAL_RULES.baselineDays);
  const earlier = close.length > 0 ? close : within(GOAL_RULES.baselineFallbackDays);
  const fromStart = earlier.length === 0;
  const settled = addDays(cutStart, GOAL_RULES.baselineDays);
  const base = fromStart ? weeks.filter((w) => w.best.date >= cutStart && w.best.date < settled) : earlier;
  const baselineKg = base.length > 0 ? Math.max(...base.map((w) => w.e1rm)) : null;
  const nowKg = current && current.best.date >= (fromStart ? settled : cutStart) ? current.e1rm : null;
  const keptPct = baselineKg !== null && nowKg !== null ? (nowKg / baselineKg) * 100 : null;
  const missing = keptPct !== null ? null : !fromStart ? 'current' : baselineKg !== null || date < settled ? 'firstWeeks' : 'baseline';
  return { cutStart, baselineKg, fromStart, nowKg, keptPct, missing };
}

export interface GoalRoad {
  exercise: string;
  goalKg: number;
  /** The weeks on the chart, oldest first. */
  weeks: GoalWeek[];
  /** The latest full picture of a week: the running one only once it beats the week before. */
  current: GoalWeek | null;
  /** To the goal from the estimate, kg; never below zero. */
  leftKg: number | null;
  /** The estimate now against about 8 weeks ago (`weeks` says how many exactly). */
  change: { kg: number; weeks: number } | null;
  /** The heaviest weight ever lifted, a fact and not an estimate. */
  heaviest: GoalSet | null;
  trend: GoalTrend | null;
  /** Null in a cut, where no arrival is given. */
  forecast: GoalForecast | null;
  /** Only in a cut. */
  keep: StrengthKeep | null;
}

export function goalRoad(input: {
  exercise: string;
  goalKg: number;
  rows: readonly SetRow[];
  weekStartDay: Weekday;
  date: IsoDate;
  /** The cut's first day while one is running. */
  cutStart: IsoDate | null;
}): GoalRoad {
  const { exercise, goalKg, date, cutStart } = input;
  const sets = goalSets(input.rows, exercise).filter((s) => s.date <= date);
  const all = bestWeeks(sets, input.weekStartDay);

  // The week still running may have had only its light day: until it beats last week, last week stands.
  const last = all.at(-1);
  const previous = all.at(-2);
  const running = last?.weekStart === startOfWeek(date, input.weekStartDay);
  const weeks = last && previous && running && last.e1rm < previous.e1rm ? all.slice(0, -1) : all;
  const current = weeks.at(-1) ?? null;

  let change: GoalRoad['change'] = null;
  if (current) {
    const ago = weeks
      .map((w) => ({ w, weeks: Math.round(daysBetween(w.weekStart, current.weekStart) / 7) }))
      .filter((a) => a.weeks >= GOAL_RULES.changeWeeks / 2 && a.weeks <= GOAL_RULES.changeWeeks + 2)
      .sort((a, b) => Math.abs(a.weeks - GOAL_RULES.changeWeeks) - Math.abs(b.weeks - GOAL_RULES.changeWeeks))[0];
    if (ago) change = { kg: current.e1rm - ago.w.e1rm, weeks: ago.weeks };
  }

  const recent = weeks.filter((w) => w.weekStart > addDays(date, -GOAL_RULES.trendWeeks * 7));
  return {
    exercise,
    goalKg,
    weeks: weeks.filter((w) => w.weekStart > addDays(date, -GOAL_RULES.chartWeeks * 7)),
    current,
    leftKg: current ? Math.max(0, goalKg - current.e1rm) : null,
    change,
    heaviest: sets.reduce<GoalSet | null>((best, s) => (best ? heavier(best, s) : s), null),
    trend: goalTrend(recent),
    forecast: cutStart === null ? goalForecast(weeks, date, goalKg) : null,
    keep: cutStart === null ? null : strengthKeep(weeks, cutStart, current, date),
  };
}
