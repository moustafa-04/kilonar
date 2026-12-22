import type { IsoDate } from '@/core/dates';
import { repairGbkArabic } from '@/core/i18n/mojibake';

import { parseCsv } from './csv';
import { parseHevyDateTime } from './dates';

/**
 * Hevy's workout export, as seen in a real file (2026-10):
 * title, start_time, end_time, description, exercise_title, superset_id,
 * exercise_notes, set_index, set_type, weight_kg, reps, distance_km,
 * duration_seconds, rpe — one row per set, dates like "23 Oct 2026, 18:40".
 * In pounds and miles the columns are weight_lbs and distance_miles.
 */
const REQUIRED = ['title', 'start_time', 'exercise_title', 'set_index', 'set_type', 'reps'] as const;

/** The weight and distance columns there can be, and what turns them into kilograms and kilometres. */
const TO_KG = { weight_kg: 1, weight_lbs: 1 / 2.20462 };
const TO_KM = { distance_km: 1, distance_miles: 1.609344 };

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

function optionalNumber(value: string | undefined, where: string): number | null {
  if (value === undefined || value.trim() === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new HevyFormatError(`${where}: "${value}" is not a number`, 'badRow');
  return n;
}

/** Hevy writes a line break inside a note as a backslash and an n. */
const optionalText = (value: string | undefined) => (value === undefined || value.trim() === '' ? null : value.replace(/\\r\\n|\\n/g, '\n'));

/** Parses and validates the whole file; throws HevyFormatError naming the row and column on bad data. */
export function parseHevyCsv(text: string): HevyExport {
  // Arabic workout names can arrive GBK-garbled from the phone's share sheet.
  const rows = parseCsv(repairGbkArabic(text));
  const header = rows[0];
  if (!header) throw new HevyFormatError('The file is empty', 'empty');
  const index = new Map(header.map((name, i) => [name.trim(), i]));
  const missing: string[] = REQUIRED.filter((name) => !index.has(name));
  if (!Object.keys(TO_KG).some((name) => index.has(name))) missing.push('weight_kg');
  if (missing.length > 0) throw new HevyFormatError(`Not a Hevy workout export: missing ${missing.join(', ')}`, 'notHevy');

  const get = (row: string[], name: string) => {
    const i = index.get(name);
    return i === undefined ? undefined : row[i];
  };
  const measure = (row: string[], units: Record<string, number>, where: string) => {
    const name = Object.keys(units).find((n) => index.has(n));
    const value = name === undefined ? null : optionalNumber(get(row, name), `${where} ${name}`);
    return name === undefined || value === null ? null : Math.round(value * (units[name] ?? 1) * 100) / 100;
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
      weightKg: measure(row, TO_KG, where),
      reps: optionalNumber(get(row, 'reps'), `${where} reps`),
      distanceKm: measure(row, TO_KM, where),
      durationS: optionalNumber(get(row, 'duration_seconds'), `${where} duration_seconds`),
      rpe: optionalNumber(get(row, 'rpe'), `${where} rpe`),
      supersetId: optionalText(get(row, 'superset_id')),
      notes: optionalText(get(row, 'exercise_notes')),
    });
  });

  if (sets.length === 0) throw new HevyFormatError('The file has no sets', 'empty');
  return { workouts: [...workouts.values()], sets };
}
