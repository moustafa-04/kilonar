import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import { musclesOf } from '../catalog';
import { type Muscle, MUSCLE_ORDER } from '../muscles';

import type { SetRow } from './strength';

/**
 * Weekly working sets per muscle (direct sets in full, helper sets at half)
 * where growth starts (MEV), where it is best (MAV, up to MRV) and past which
 * extra sets mostly add fatigue.
 */
export const LANDMARKS = { mev: 6, mav: 10, mrv: 18 } as const;
/** The bar's end: some room past MRV so "too much" shows. */
export const LANDMARK_SCALE = 24;

export type VolumeZone = 'maintenance' | 'mev' | 'mav' | 'over';

export function volumeZone(sets: number): VolumeZone {
  if (sets < LANDMARKS.mev) return 'maintenance';
  if (sets < LANDMARKS.mav) return 'mev';
  return sets <= LANDMARKS.mrv ? 'mav' : 'over';
}

/** The big muscles a balanced program grows: shown even at zero, since that is where gaps hide. */
const CORE_MUSCLES: ReadonlySet<Muscle> = new Set([
  'chest',
  'back',
  'sideDelts',
  'rearDelts',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
]);

/** A muscle trained directly within this many days is one being worked on. */
const TRACKED_DAYS = 28;

export interface MuscleVolume {
  muscle: Muscle;
  /** Working sets per week: `direct + helper`. */
  sets: number;
  /** Sets of exercises that target it. */
  direct: number;
  /** Half of the sets where it only helps. */
  helper: number;
  zone: VolumeZone;
  /** A core muscle, or one trained directly in the last 4 weeks: a shortfall is worth a word. */
  tracked: boolean;
}

export interface VolumeRadar {
  from: IsoDate;
  to: IsoDate;
  /** Sets are per week: totals over the window divided by this. */
  weeks: number;
  muscles: MuscleVolume[];
  /** Exercises in the window that match no muscle: their sets are not counted. */
  unmapped: string[];
  /** The latest training day up to `to`, or null with no training at all. */
  lastTrained: IsoDate | null;
}

const isWorkingSet = (s: SetRow) => s.setType !== 'warmup';

/**
 * Weekly sets per muscle over [from, to] (one week, or the average of several).
 * Muscles shown are the tracked ones and any with sets; the rest stay out.
 */
export function volumeRadar(rows: readonly SetRow[], from: IsoDate, to: IsoDate): VolumeRadar {
  const weeks = (daysBetween(from, to) + 1) / 7;
  const trackedFrom = addDays(to, -(TRACKED_DAYS - 1));
  const direct = new Map<Muscle, number>();
  const helper = new Map<Muscle, number>();
  const trainedDirectly = new Set<Muscle>(CORE_MUSCLES);
  const unmapped = new Set<string>();
  let lastTrained: IsoDate | null = null;

  for (const row of rows) {
    if (row.date > to || !isWorkingSet(row)) continue;
    if (lastTrained === null || row.date > lastTrained) lastTrained = row.date;
    const muscles = musclesOf(row.exercise);
    const target = muscles[0]?.muscle ?? 'other';
    if (row.date >= trackedFrom) trainedDirectly.add(target);
    if (row.date < from) continue;
    if (target === 'other') unmapped.add(row.exercise);
    for (const { muscle, share } of muscles) {
      const into = share === 1 ? direct : helper;
      into.set(muscle, (into.get(muscle) ?? 0) + share);
    }
  }

  const muscles = MUSCLE_ORDER.flatMap((muscle): MuscleVolume[] => {
    const d = (direct.get(muscle) ?? 0) / weeks;
    const h = (helper.get(muscle) ?? 0) / weeks;
    const tracked = trainedDirectly.has(muscle);
    if (muscle === 'other' || (!tracked && d + h === 0)) return [];
    return [{ muscle, sets: d + h, direct: d, helper: h, zone: volumeZone(d + h), tracked }];
  });
  return { from, to, weeks, muscles, unmapped: [...unmapped].sort(), lastTrained };
}

export interface VolumeSummary {
  /** Nothing trained in the window. */
  empty: boolean;
  inMav: Muscle[];
  over: MuscleVolume[];
  /** Tracked muscles under MEV, with the whole sets that would bring them there. */
  short: { muscle: Muscle; toMev: number }[];
  /** Core muscles without a single direct set in the window (helper sets don't count): gaps in the program. */
  untrained: Muscle[];
}

export function volumeSummary(radar: VolumeRadar): VolumeSummary {
  return {
    untrained: radar.muscles.filter((m) => CORE_MUSCLES.has(m.muscle) && m.direct === 0).map((m) => m.muscle),
    empty: radar.muscles.every((m) => m.sets === 0),
    inMav: radar.muscles.filter((m) => m.zone === 'mav').map((m) => m.muscle),
    over: radar.muscles.filter((m) => m.zone === 'over'),
    short: radar.muscles
      .filter((m) => m.tracked && m.zone === 'maintenance')
      .map((m) => ({ muscle: m.muscle, toMev: Math.ceil(LANDMARKS.mev - m.sets - 1e-9) })),
  };
}
