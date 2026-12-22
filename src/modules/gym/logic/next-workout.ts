import { addDays, type IsoDate, weekdayOf } from '@/core/dates';
import type { PlannedWorkout, WorkoutFocus } from '@/core/modules/types';

import { muscleOf } from '../catalog';
import type { Muscle } from '../muscles';

import { type SetRow, variantOf } from './strength';

/** Which side of the split each target muscle belongs to; abs, lower back and the rest don't decide it. */
const SIDE: Partial<Record<Muscle, 'push' | 'pull' | 'legs'>> = {
  chest: 'push',
  frontDelts: 'push',
  sideDelts: 'push',
  triceps: 'push',
  back: 'pull',
  rearDelts: 'pull',
  biceps: 'pull',
  forearms: 'pull',
  traps: 'pull',
  quads: 'legs',
  hamstrings: 'legs',
  glutes: 'legs',
  adductors: 'legs',
  calves: 'legs',
};

/** A day is push or pull when 60% of its sets are, legs from half; a little leg work on an upper day doesn't change it. */
export function focusOf(sets: readonly Pick<SetRow, 'exercise' | 'setType'>[]): WorkoutFocus | null {
  const count = { push: 0, pull: 0, legs: 0 };
  for (const s of sets) {
    const side = s.setType === 'warmup' ? undefined : SIDE[muscleOf(s.exercise)];
    if (side) count[side]++;
  }
  const total = count.push + count.pull + count.legs;
  if (total === 0) return null;
  if (count.legs / total >= 0.5) return 'legs';
  if (count.push / total >= 0.6) return 'push';
  if (count.pull / total >= 0.6) return 'pull';
  return count.legs / total < 0.2 ? 'upper' : 'full';
}

/** One workout as stored: local 'YYYY-MM-DDTHH:MM' start. */
export interface WorkoutRecord {
  start: string;
  /** Local 'YYYY-MM-DDTHH:MM'; null when it isn't known. */
  end: string | null;
  date: IsoDate;
  title: string;
}

const minutesOf = (local: string): number | null => {
  const m = /T(\d{2}):(\d{2})/.exec(local);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? null) : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
};

const SCHEDULE_DAYS = 28;

/**
 * Today's workout from the schedule: the kind done on this weekday in at
 * least 2 of the last 4 weeks (or today's, if already in), its focus from the
 * muscles it trains, and its usual start. On another day the focus is the
 * other side of the last workout (push after pull and back), so a moved
 * session still gets a sensible guess. Null without any recent training.
 */
export function planWorkout(workouts: readonly WorkoutRecord[], sets: readonly SetRow[], date: IsoDate): PlannedWorkout | null {
  const from = addDays(date, -SCHEDULE_DAYS);
  const recent = workouts.filter((w) => w.date >= from && w.date < date);
  const todays = workouts.filter((w) => w.date === date);
  if (recent.length === 0 && todays.length === 0) return null;

  const sameWeekday = recent.filter((w) => weekdayOf(w.date) === weekdayOf(date));
  const usual = new Set(sameWeekday.map((w) => w.date)).size >= 2;
  const basis = todays.length > 0 ? todays : usual ? sameWeekday : [];
  const setsOf = (list: readonly WorkoutRecord[]) => {
    const starts = new Set(list.map((w) => w.start));
    return sets.filter((s) => starts.has(s.workoutStart));
  };

  let focus = basis.length > 0 ? focusOf(setsOf(basis)) : null;
  if (focus === null) {
    const last = [...recent].sort((a, b) => (a.start < b.start ? -1 : 1)).at(-1);
    const lastFocus = last ? focusOf(setsOf([last])) : null;
    focus = lastFocus === 'push' ? 'pull' : lastFocus === 'pull' ? 'push' : lastFocus;
  }
  const titles = new Map<string, number>();
  for (const w of basis) {
    const title = variantOf(w.title);
    if (title) titles.set(title, (titles.get(title) ?? 0) + 1);
  }
  const starts = (list: readonly WorkoutRecord[]) => list.flatMap((w) => minutesOf(w.start) ?? []);
  // A plausible length only: a workout left open for hours says nothing.
  const lengths = (list: readonly WorkoutRecord[]) =>
    list.flatMap((w) => {
      const start = minutesOf(w.start);
      const end = w.end === null ? null : minutesOf(w.end);
      const length = start === null || end === null ? null : end - start;
      return length !== null && length >= 10 && length <= 180 ? [length] : [];
    });

  return {
    trainingDay: todays.length > 0 || usual,
    focus,
    title: [...titles].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    startMin: median(starts(basis)) ?? median(starts(recent)),
    minutes: todays.length > 0 ? lengths(todays).reduce((s, m) => s + m, 0) || null : (median(lengths(basis)) ?? median(lengths(recent))),
    done: todays.length > 0,
  };
}
