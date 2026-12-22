import type { IsoDate } from '@/core/dates';
import { formatDecimal, parseDecimal } from '@/core/i18n/format';

import type { LogKind } from '../exercises';

import type { Suggestion, WorkSet } from './progression';

/** One line of the logger, as typed. */
export interface DraftSet {
  weight: string;
  /** Repetitions; for a hold, its seconds. */
  reps: string;
  done: boolean;
  warmup: boolean;
}

export interface DraftExercise {
  /** Its own number: the same exercise can be in a workout twice. */
  id: number;
  name: string;
  sets: DraftSet[];
  note: string;
}

/** The workout being logged, kept in the database at every change until it's saved or thrown away. */
export interface WorkoutDraft {
  /** Local 'YYYY-MM-DDTHH:MM'. */
  startTime: string;
  /** Where a stored workout ended, while it's being changed; a new one ends with its last ticked set. */
  endTime: string | null;
  title: string;
  note: string;
  exercises: DraftExercise[];
  /** The stored workout being changed (its start time); null for a new one. */
  editing: string | null;
  /** ISO instant of the last ticked set, for the rest clock and the workout's end. */
  lastSetAt: string | null;
}

/** When the workout ended, local 'YYYY-MM-DDTHH:MM': with its last ticked set, on the day itself; else unknown. */
export function endOf(draft: WorkoutDraft): string | null {
  if (draft.editing !== null) return draft.endTime;
  const last = draft.lastSetAt === null ? null : localMinute(new Date(draft.lastSetAt));
  return last !== null && last > draft.startTime && last.slice(0, 10) === draft.startTime.slice(0, 10) ? last : null;
}

/** A set as stored. On an assisted machine the weight is its help. */
export interface StoredSet {
  setType: string;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
}

/** Beyond these it's a typing mistake. */
export const SET_LIMITS = { kg: 1000, reps: 200, seconds: 7200 } as const;

const numberText = (value: number | null) => (value === null ? '' : formatDecimal(value, 0, 2));

export const emptySet = (): DraftSet => ({ weight: '', reps: '', done: false, warmup: false });

/** One more set, like the last one. */
export const nextSet = (sets: readonly DraftSet[]): DraftSet => {
  const last = sets.at(-1);
  return last ? { ...last, done: false, warmup: false } : emptySet();
};

export const newExercise = (exercises: readonly DraftExercise[], name: string, sets: DraftSet[]): DraftExercise => ({
  id: Math.max(0, ...exercises.map((e) => e.id)) + 1,
  name,
  sets: sets.length > 0 ? sets : [emptySet()],
  note: '',
});

/**
 * The numbers of a set, or null when one is missing or can't be right. The
 * weight may stay empty where the body or the clock is the load.
 */
export function readSet(set: DraftSet, kind: LogKind): Omit<StoredSet, 'setType'> | null {
  const typed = set.weight.trim();
  const weight = typed === '' ? null : parseDecimal(typed);
  if (typed !== '' && (weight === null || weight > SET_LIMITS.kg)) return null;
  const optional = kind === 'reps' || kind === 'time';
  if (weight === null && !optional) return null;
  const weightKg = optional && weight === 0 ? null : weight;

  const count = parseDecimal(set.reps);
  if (count === null || !Number.isInteger(count) || count < 1) return null;
  if (kind === 'time') return count > SET_LIMITS.seconds ? null : { weightKg, reps: null, durationS: count };
  return count > SET_LIMITS.reps ? null : { weightKg, reps: count, durationS: null };
}

/** How far along the workout is. */
export function progressOf(draft: WorkoutDraft): { done: number; all: number } {
  const sets = draft.exercises.flatMap((e) => e.sets);
  return { done: sets.filter((s) => s.done).length, all: sets.length };
}

export interface SetToStore extends StoredSet {
  exercise: string;
  exerciseOrder: number;
  setIndex: number;
  notes: string | null;
}

export type DraftSets = { ok: true; sets: SetToStore[] } | { ok: false; reason: 'nothingDone' } | { ok: false; reason: 'invalid'; exercise: string };

/** The ticked sets, ready to store. An exercise done twice in the workout is one series of sets, in order. */
export function setsToStore(draft: WorkoutDraft, kindOf: (exercise: string) => LogKind): DraftSets {
  const sets: SetToStore[] = [];
  const counts = new Map<string, number>();
  for (const e of draft.exercises) {
    for (const set of e.sets) {
      if (!set.done) continue;
      const numbers = readSet(set, kindOf(e.name));
      if (!numbers) return { ok: false, reason: 'invalid', exercise: e.name };
      const count = counts.get(e.name) ?? 0;
      counts.set(e.name, count + 1);
      sets.push({
        ...numbers,
        setType: set.warmup ? 'warmup' : 'normal',
        exercise: e.name,
        exerciseOrder: [...counts.keys()].indexOf(e.name),
        setIndex: count,
        notes: e.note.trim() || null,
      });
    }
  }
  return sets.length > 0 ? { ok: true, sets } : { ok: false, reason: 'nothingDone' };
}

/** Every working set the suggestion asks for: the new load where the top one was, lighter sets as they were. */
export function suggestedSets({ last, step }: Suggestion): WorkSet[] {
  if (step.kind === 'repeat') return step.sets;
  const top = Math.max(0, ...last.sets.map((s) => s.weightKg ?? 0));
  return last.sets.map((s) => ((s.weightKg ?? 0) === top ? { weightKg: step.weightKg, reps: step.reps } : s));
}

/** The lines for an exercise done before: last time's sets, moved on by the suggestion where there is one. */
export function setsFromLastTime(last: readonly StoredSet[], suggestion: Suggestion | null, kind: LogKind): DraftSet[] {
  const working = last.filter((s) => s.setType !== 'warmup');
  const targets = suggestion && kind !== 'time' ? suggestedSets(suggestion) : null;
  const line = (weightKg: number | null, count: number | null, warmup: boolean): DraftSet => ({
    weight: numberText(weightKg),
    reps: numberText(count),
    done: false,
    warmup,
  });
  const work = (i: number): DraftSet => {
    const then = working[i] ?? working.at(-1);
    const target = targets?.[i];
    // A machine's help isn't a load, so the suggestion leaves it alone.
    const weightKg = target && kind !== 'assisted' ? target.weightKg : (then?.weightKg ?? null);
    return line(weightKg, target?.reps ?? then?.reps ?? then?.durationS ?? null, false);
  };

  let n = 0;
  const lines = last.map((s) => (s.setType === 'warmup' ? line(s.weightKg, s.reps ?? s.durationS, true) : work(n++)));
  for (; n < (targets?.length ?? 0); n++) lines.push(work(n));
  return lines;
}

/** The lines of a stored exercise, all ticked, to change them. */
export const setsFromStored = (sets: readonly StoredSet[]): DraftSet[] =>
  sets.map((s) => ({
    weight: numberText(s.weightKg),
    reps: numberText(s.reps ?? s.durationS),
    done: true,
    warmup: s.setType === 'warmup',
  }));

const two = (n: number) => String(n).padStart(2, '0');

/** Local 'YYYY-MM-DDTHH:MM' of a moment. */
export const localMinute = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;

/**
 * The same workout on another day. A new one starts now when that's today,
 * and at noon on any other day, whose hour nobody asked for; a stored one
 * keeps its hours.
 */
export function moveToDay(draft: WorkoutDraft, date: IsoDate, now: Date): WorkoutDraft {
  if (draft.editing !== null) {
    return { ...draft, startTime: `${date}${draft.startTime.slice(10)}`, endTime: draft.endTime && `${date}${draft.endTime.slice(10)}` };
  }
  return { ...draft, startTime: localMinute(now).startsWith(date) ? localMinute(now) : `${date}T12:00` };
}

/** The minute after a local minute. */
export function minuteAfter(local: string): string {
  const [date = '', time = ''] = local.split('T');
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  const [h = 0, min = 0] = time.split(':').map(Number);
  return localMinute(new Date(y, m - 1, d, h, min + 1));
}
