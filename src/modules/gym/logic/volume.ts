import { addDays, type IsoDate, startOfWeek, type Weekday } from '@/core/dates';

import { muscleOf } from '../catalog';
import type { Muscle } from '../muscles';

import type { SetRow } from './strength';

export interface WeekVolume {
  weekStart: IsoDate;
  /** Distinct days with at least one set: same-day workouts count once. */
  trainingDays: number;
  sets: number;
  tonnageKg: number;
  setsByMuscle: Partial<Record<Muscle, number>>;
}

const isWorkingSet = (s: SetRow) => s.setType !== 'warmup';

/** Volume per calendar week from `from` to `to`, oldest first; weeks without training are included as zeros. */
export function weeklyVolume(rows: readonly SetRow[], weekStartDay: Weekday, from: IsoDate, to: IsoDate): WeekVolume[] {
  const weeks = new Map<IsoDate, WeekVolume & { days: Set<IsoDate> }>();
  for (let ws = startOfWeek(from, weekStartDay); ws <= to; ws = addDays(ws, 7)) {
    weeks.set(ws, { weekStart: ws, trainingDays: 0, sets: 0, tonnageKg: 0, setsByMuscle: {}, days: new Set() });
  }
  for (const row of rows) {
    if (row.date < from || row.date > to || !isWorkingSet(row)) continue;
    const week = weeks.get(startOfWeek(row.date, weekStartDay));
    if (!week) continue;
    week.days.add(row.date);
    week.sets++;
    if (row.weightKg !== null && row.reps !== null) week.tonnageKg += row.weightKg * row.reps;
    const muscle = muscleOf(row.exercise);
    week.setsByMuscle[muscle] = (week.setsByMuscle[muscle] ?? 0) + 1;
  }
  return [...weeks.values()].map(({ days, ...week }) => ({ ...week, trainingDays: days.size }));
}
