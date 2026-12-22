import type { IsoDate } from '@/core/dates';
import { repairGbkArabic } from '@/core/i18n/mojibake';

import { parseCsv } from './csv';

/**
 * Hevy's workout export, as seen in a real file (2026-10):
 * title, start_time, end_time, description, exercise_title, superset_id,
 * exercise_notes, set_index, set_type, weight_kg, reps, distance_km,
 * duration_seconds, rpe — one row per set, dates like "23 Oct 2026, 18:40".
 */
const REQUIRED = ['title', 'start_time', 'exercise_title', 'set_index', 'set_type', 'weight_kg', 'reps'] as const;

export interface HevyWorkout {
  /** Local date-time 'YYYY-MM-DDTHH:MM'. */
  startTime: string;
  endTime: string | null;
  date: IsoDate;
  title: string;
  description: string | null;
}

export interface HevySet {
  workoutStart: string;
  exercise: string;
  /** The exercise's place in the workout. */
  exerciseOrder: number;
  /** The set's place among the workout's sets of this exercise. */
  setIndex: number;
  setType: string;
  weightKg: number | null;
  reps: number | null;
  distanceKm: number | null;
  durationS: number | null;
  rpe: number | null;
  supersetId: string | null;
  notes: string | null;
}

export interface HevyExport {
  workouts: HevyWorkout[];
  sets: HevySet[];
}

/** What is wrong with the file; the message says where, for whoever looks closer. */
export class HevyFormatError extends Error {
  constructor(
    message: string,
    readonly code: 'notHevy' | 'badRow' | 'empty',
  ) {
    super(message);
  }
}

const MONTHS: Record<string, number> = {
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
};

const pad = (n: number | string) => String(n).padStart(2, '0');

/** "23 Oct 2026, 18:40" (Hevy) or ISO "2026-10-23 18:40[:ss]" → "2026-10-23T18:40", or null. */
export function parseHevyDateTime(value: string): string | null {
  const hevy = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4}), (\d{1,2}):(\d{2})$/.exec(value.trim());
  if (hevy) {
    const [, day, mon, year, hour, minute] = hevy;
    const month = MONTHS[mon ?? ''];
    if (!month || !day || !hour) return null;
    return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${minute}`;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(:\d{2})?$/.exec(value.trim());
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}T${iso[4]}:${iso[5]}`;
  return null;
}

function optionalNumber(value: string | undefined, where: string): number | null {
  if (value === undefined || value.trim() === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new HevyFormatError(`${where}: "${value}" is not a number`, 'badRow');
  return n;
}

const optionalText = (value: string | undefined) => (value === undefined || value.trim() === '' ? null : value);

/** Parses and validates the whole file; throws HevyFormatError naming the row and column on bad data. */
export function parseHevyCsv(text: string): HevyExport {
  // Arabic workout names can arrive GBK-garbled from the phone's share sheet.
  const rows = parseCsv(repairGbkArabic(text));
  const header = rows[0];
  if (!header) throw new HevyFormatError('The file is empty', 'empty');
  const index = new Map(header.map((name, i) => [name.trim(), i]));
  const missing = REQUIRED.filter((name) => !index.has(name));
  if (missing.length > 0) throw new HevyFormatError(`Not a Hevy workout export: missing ${missing.join(', ')}`, 'notHevy');

  const get = (row: string[], name: string) => {
    const i = index.get(name);
    return i === undefined ? undefined : row[i];
  };

  const workouts = new Map<string, HevyWorkout>();
  // Each workout's exercises in the order they come, with how many sets each has so far: an exercise done
  // twice in a workout restarts at set 0 in the file, and one series of sets here.
  const counts = new Map<string, Map<string, number>>();
  const sets: HevySet[] = [];
  rows.slice(1).forEach((row, i) => {
    const where = `row ${i + 2}`;
    const startRaw = get(row, 'start_time') ?? '';
    const startTime = parseHevyDateTime(startRaw);
    if (!startTime) throw new HevyFormatError(`${where}: unknown date "${startRaw}"`, 'badRow');
    const exercise = (get(row, 'exercise_title') ?? '').trim();
    if (!exercise) throw new HevyFormatError(`${where}: missing exercise_title`, 'badRow');
    const setIndex = optionalNumber(get(row, 'set_index'), `${where} set_index`);
    if (setIndex === null || !Number.isInteger(setIndex)) throw new HevyFormatError(`${where}: bad set_index`, 'badRow');

    if (!workouts.has(startTime)) {
      const endRaw = get(row, 'end_time');
      workouts.set(startTime, {
        startTime,
        endTime: endRaw ? parseHevyDateTime(endRaw) : null,
        date: startTime.slice(0, 10),
        title: (get(row, 'title') ?? '').trim(),
        description: optionalText(get(row, 'description')),
      });
    }
    const seen = counts.get(startTime) ?? new Map<string, number>();
    counts.set(startTime, seen);
    const count = seen.get(exercise) ?? 0;
    seen.set(exercise, count + 1);
    sets.push({
      workoutStart: startTime,
      exercise,
      exerciseOrder: [...seen.keys()].indexOf(exercise),
      setIndex: count,
      setType: (get(row, 'set_type') ?? '').trim() || 'normal',
      weightKg: optionalNumber(get(row, 'weight_kg'), `${where} weight_kg`),
      reps: optionalNumber(get(row, 'reps'), `${where} reps`),
      distanceKm: optionalNumber(get(row, 'distance_km'), `${where} distance_km`),
      durationS: optionalNumber(get(row, 'duration_seconds'), `${where} duration_seconds`),
      rpe: optionalNumber(get(row, 'rpe'), `${where} rpe`),
      supersetId: optionalText(get(row, 'superset_id')),
      notes: optionalText(get(row, 'exercise_notes')),
    });
  });

  if (sets.length === 0) throw new HevyFormatError('The file has no sets', 'empty');
  return { workouts: [...workouts.values()], sets };
}
