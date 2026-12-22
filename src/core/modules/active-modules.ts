import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import type {
  AppModule,
  BodyProfile,
  DayReadiness,
  FuelCheck,
  LiftSession,
  LiftSet,
  MetricDef,
  MetricEvent,
  PlannedWorkout,
  TrainingSignal,
  WorkoutWindow,
} from './types';

let activeModules: readonly AppModule[] = [];

/**
 * Lets modules use each other's data without importing each other: the app
 * registers its modules once at startup (DbProvider), tests register fakes.
 */
export function setActiveModules(modules: readonly AppModule[]): void {
  activeModules = modules;
}

export function getActiveModules(): readonly AppModule[] {
  return activeModules;
}

/** Training performance per day from every module that provides it, oldest first. */
export async function loadTrainingSignals(db: Db, from: IsoDate, to: IsoDate): Promise<TrainingSignal[]> {
  const lists = await Promise.all(activeModules.map((m) => m.trainingSignals?.(db, from, to) ?? []));
  return lists.flat().sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Lift sessions from every module that provides them, oldest first. */
export async function loadLiftSessions(db: Db, from: IsoDate, to: IsoDate): Promise<LiftSession[]> {
  const lists = await Promise.all(activeModules.map((m) => m.liftSessions?.(db, from, to) ?? []));
  return lists.flat().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Working sets from every module that provides them, oldest first. */
export async function loadLiftSets(db: Db, from: IsoDate, to: IsoDate): Promise<LiftSet[]> {
  const lists = await Promise.all(activeModules.map((m) => m.liftSets?.(db, from, to) ?? []));
  return lists.flat().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Workouts from every module that provides them, oldest first. */
export async function loadWorkoutWindows(db: Db, from: IsoDate, to: IsoDate): Promise<WorkoutWindow[]> {
  const lists = await Promise.all(activeModules.map((m) => m.workoutWindows?.(db, from, to) ?? []));
  return lists.flat().sort((a, b) => (a.start < b.start ? -1 : 1));
}

/** The last day every workout source has reported in full; null when none has (every day then counts as known). */
export async function loadWorkoutsKnownThrough(db: Db): Promise<IsoDate | null> {
  const dates = await Promise.all(activeModules.map((m) => m.workoutsKnownThrough?.(db) ?? null));
  const known = dates.filter((d): d is IsoDate => d !== null).sort();
  return known[0] ?? null;
}

/** How fed and recovered [from, to] was, from the first module that knows; null when none does. */
export async function loadFuelCheck(db: Db, from: IsoDate, to: IsoDate): Promise<FuelCheck | null> {
  for (const m of activeModules) {
    const check = await m.fuelCheck?.(db, from, to);
    if (check) return check;
  }
  return null;
}

/** Sleep and resting HR against your normal on each date, from the first module that knows; empty when none does. */
export async function loadDayReadiness(db: Db, dates: readonly IsoDate[]): Promise<DayReadiness[]> {
  for (const m of activeModules) {
    const days = await m.dayReadiness?.(db, dates);
    if (days && days.length > 0) return days;
  }
  return [];
}

/** Today's planned workout from the first module that has one, or null. */
export async function loadPlannedWorkout(db: Db, date: IsoDate): Promise<PlannedWorkout | null> {
  for (const m of activeModules) {
    const plan = await m.plannedWorkout?.(db, date);
    if (plan) return plan;
  }
  return null;
}

/** The first day of the cut running on `date`; null outside a cut. */
export async function loadCutStart(db: Db, date: IsoDate): Promise<IsoDate | null> {
  for (const m of activeModules) {
    const start = await m.cutStart?.(db, date);
    if (start) return start;
  }
  return null;
}

/** The body profile from the first module that has one, or null. */
export async function loadBodyProfile(db: Db): Promise<BodyProfile | null> {
  for (const m of activeModules) {
    const profile = await m.bodyProfile?.(db);
    if (profile) return profile;
  }
  return null;
}

export interface MetricCatalog {
  defs: MetricDef[];
  values: Map<string, Map<IsoDate, number>>;
  events: MetricEvent[];
}

/** Every module's daily metrics for [from, to], for the pattern detector. */
export async function loadMetricCatalog(db: Db, from: IsoDate, to: IsoDate): Promise<MetricCatalog> {
  const groups = activeModules.flatMap((m) => m.metrics ?? []);
  const loaded = await Promise.all(
    groups.map(async (g) => ({ values: await g.load(db, from, to), events: (await g.events?.(db, from, to)) ?? [] })),
  );
  const values = new Map<string, Map<IsoDate, number>>();
  for (const l of loaded) for (const [id, series] of l.values) values.set(id, series);
  return {
    defs: groups.flatMap((g) => g.metrics),
    values,
    events: loaded.flatMap((l) => l.events).sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

/** A few daily metrics by id (e.g. 'nutrition.carbs'), loading only the groups that hold them. */
export async function loadMetricSeries(
  db: Db,
  ids: readonly string[],
  from: IsoDate,
  to: IsoDate,
): Promise<Map<string, Map<IsoDate, number>>> {
  const groups = activeModules
    .flatMap((m) => m.metrics ?? [])
    .filter((g) => g.metrics.some((d) => ids.includes(d.id)));
  const loaded = await Promise.all(groups.map((g) => g.load(db, from, to)));
  const out = new Map<string, Map<IsoDate, number>>();
  for (const id of ids) {
    const series = loaded.find((l) => l.has(id))?.get(id);
    if (series) out.set(id, series);
  }
  return out;
}

/** The latest large data import across modules (ISO), or null. */
export async function latestBulkImport(db: Db): Promise<string | null> {
  const times = await Promise.all(activeModules.map((m) => m.bulkImportedAt?.(db) ?? null));
  return times.reduce<string | null>((latest, t) => (t !== null && (latest === null || t > latest) ? t : latest), null);
}
