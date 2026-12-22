import { addDays, daysBetween, type IsoDate } from '@/core/dates';

/** One logged set joined with its workout. */
export interface SetRow {
  workoutStart: string;
  date: IsoDate;
  title: string;
  exercise: string;
  setIndex: number;
  setType: string;
  /** What was lifted; never the help of an assisted machine (see assistKg). */
  weightKg: number | null;
  reps: number | null;
  /** For a hold (plank): how long it lasted. */
  durationS?: number | null;
  /** The weight an assisted machine took off: less of it is harder, so it never counts as lifted. */
  assistKg?: number | null;
}

/** A set in short: "79×10", "×12" at body weight, "-20×8" with a machine's help, "0:45" for a hold. */
export function setText(s: Pick<SetRow, 'weightKg' | 'reps' | 'durationS' | 'assistKg'>): string | null {
  const weight = s.weightKg !== null && s.weightKg > 0 ? String(s.weightKg) : s.assistKg ? `-${s.assistKg}` : '';
  if (s.reps !== null) return `${weight}×${s.reps}`;
  if (!s.durationS) return null;
  const seconds = Math.round(s.durationS);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return weight ? `${weight}×${time}` : time;
}

/** Estimated one-rep max (Epley): w × (1 + reps / 30); a single is the weight itself. */
export function e1rm(weightKg: number | null, reps: number | null): number | null {
  if (weightKg === null || reps === null || weightKg <= 0 || reps < 1) return null;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

/** Warm-ups never count: not in e1RM, volume, records or plans. */
export const isWorkingSet = (s: Pick<SetRow, 'setType'>) => s.setType !== 'warmup';

// Hevy's automatic names ("Evening workout 🏋️") say nothing about the machine used.
const GENERIC_TITLE = /^(morning|afternoon|evening|night|midday|lunch)?\s*workout\b/i;

/**
 * Which kind of workout a set belongs to. The same exercise on two training
 * days is often on two machines, and in another place in the order, so each
 * workout title is its own strength series. Automatic titles map to ''.
 */
export function variantOf(title: string): string {
  const clean = title.trim();
  return GENERIC_TITLE.test(clean) ? '' : clean;
}

export interface Session {
  exercise: string;
  variant: string;
  date: IsoDate;
  /** Best e1RM of the day; null when no set had both weight and reps. */
  bestE1rm: number | null;
  /** The set that gave the best e1RM. */
  top: { weightKg: number; reps: number } | null;
  sets: number;
  tonnageKg: number;
  /** e.g. ["79×10", "79×8"] in set order. */
  setsText: string[];
}

export const seriesKey = (exercise: string, variant: string) => `${exercise}|${variant}`;

/** Groups working sets into one session per exercise, variant and day (same-day workouts merge). */
export function buildSessions(rows: readonly SetRow[]): Session[] {
  const sessions = new Map<string, Session>();
  const sorted = [...rows].sort((a, b) =>
    a.workoutStart === b.workoutStart ? a.setIndex - b.setIndex : a.workoutStart < b.workoutStart ? -1 : 1,
  );
  for (const row of sorted) {
    if (!isWorkingSet(row)) continue;
    const variant = variantOf(row.title);
    const key = `${seriesKey(row.exercise, variant)}|${row.date}`;
    const session = sessions.get(key) ?? {
      exercise: row.exercise,
      variant,
      date: row.date,
      bestE1rm: null,
      top: null,
      sets: 0,
      tonnageKg: 0,
      setsText: [],
    };
    session.sets++;
    if (row.weightKg !== null && row.reps !== null) session.tonnageKg += row.weightKg * row.reps;
    const text = setText(row);
    if (text) session.setsText.push(text);
    const estimate = e1rm(row.weightKg, row.reps);
    if (estimate !== null && (session.bestE1rm === null || estimate > session.bestE1rm)) {
      session.bestE1rm = estimate;
      session.top = { weightKg: row.weightKg ?? 0, reps: row.reps ?? 0 };
    }
    sessions.set(key, session);
  }
  return [...sessions.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Sessions split by exercise + variant, each oldest first. */
export function groupSeries(sessions: readonly Session[]): Map<string, Session[]> {
  const series = new Map<string, Session[]>();
  for (const s of sessions) {
    const key = seriesKey(s.exercise, s.variant);
    const list = series.get(key) ?? [];
    list.push(s);
    series.set(key, list);
  }
  return series;
}

/** A record needs some history behind it, or every early session would be one. */
export const MIN_SESSIONS_BEFORE_PR = 3;

export interface PersonalBest {
  e1rm: number;
  date: IsoDate;
  weightKg: number;
  reps: number;
}

/** The all-time best e1RM of one series, or null if nothing had weight and reps. */
export function personalBest(series: readonly Session[]): PersonalBest | null {
  let best: PersonalBest | null = null;
  for (const s of series) {
    if (s.bestE1rm !== null && s.top && (!best || s.bestE1rm > best.e1rm)) {
      best = { e1rm: s.bestE1rm, date: s.date, weightKg: s.top.weightKg, reps: s.top.reps };
    }
  }
  return best;
}

/** Whether a best counts as a record: it beat enough earlier sessions, instead of being one of the first. */
export function isRecord(series: readonly Session[], best: PersonalBest): boolean {
  return series.filter((s) => s.date < best.date).length >= MIN_SESSIONS_BEFORE_PR;
}

export type ProgressStatus = 'progress' | 'plateau' | 'notEnoughData' | 'inactive';

export interface ProgressCheck {
  status: ProgressStatus;
  sessionsInWindow: number;
  bestInWindow: number | null;
  bestBefore: number | null;
  daysSincePr: number | null;
}

/**
 * Plateau detection for one series: within the last `windowDays` (with at
 * least `minSessions` sessions there and before), did the best e1RM beat
 * everything before the window? Comparing best-of-window, not session to
 * session, keeps the check honest when loads vary between days.
 */
export function progressCheck(
  series: readonly Session[],
  date: IsoDate,
  windowDays = 28,
  minSessions = 3,
): ProgressCheck {
  const windowStart = addDays(date, -(windowDays - 1));
  const inWindow = series.filter((s) => s.date >= windowStart && s.date <= date && s.bestE1rm !== null);
  const before = series.filter((s) => s.date < windowStart && s.bestE1rm !== null);
  const max = (list: readonly Session[]) => (list.length ? Math.max(...list.map((s) => s.bestE1rm ?? 0)) : null);
  const bestInWindow = max(inWindow);
  const bestBefore = max(before);
  const pb = personalBest(series.filter((s) => s.date <= date));

  let status: ProgressStatus;
  if (inWindow.length === 0) status = 'inactive';
  else if (inWindow.length < minSessions || before.length < minSessions) status = 'notEnoughData';
  else status = (bestInWindow ?? 0) > (bestBefore ?? 0) + 1e-9 ? 'progress' : 'plateau';

  return {
    status,
    sessionsInWindow: inWindow.length,
    bestInWindow,
    bestBefore,
    daysSincePr: pb ? daysBetween(pb.date, date) : null,
  };
}
