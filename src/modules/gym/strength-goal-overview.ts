import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadCutStart } from '@/core/modules/active-modules';
import { coreSettings } from '@/core/settings/core-settings';

import { logKindOf } from './catalog';
import { type GoalRoad, goalRoad } from './logic/strength-goal';
import { listSetRows } from './repo/gym-repo';
import { gymSettings } from './settings';

/** The lifts offered to someone who hasn't trained any yet. */
const BIG_THREE = ['Bench Press (Barbell)', 'Squat (Barbell)', 'Deadlift (Barbell)'] as const;
/** The ones trained most are read from this far back. */
const RECENT_DAYS = 90;
const OFFERED = 6;

export interface StrengthGoalOverview {
  /** Null until a goal is chosen. */
  road: GoalRoad | null;
  /** The lifts a goal is offered for: the ones trained most, then the big three. */
  lifts: string[];
}

export async function loadStrengthGoal(db: Db, date: IsoDate): Promise<StrengthGoalOverview> {
  const [{ strengthGoal: goal }, core, cutStart, rows] = await Promise.all([
    gymSettings.load(db),
    coreSettings.load(db),
    loadCutStart(db, date),
    listSetRows(db, { from: addDays(date, -RECENT_DAYS) }),
  ]);
  const days = new Map<string, Set<IsoDate>>();
  for (const r of rows) {
    if (r.weightKg === null || logKindOf(r.exercise) !== 'weight') continue;
    days.set(r.exercise, (days.get(r.exercise) ?? new Set()).add(r.date));
  }
  const trained = [...days].sort((a, b) => b[1].size - a[1].size).map(([exercise]) => exercise);
  const lifts = [...new Set([...trained.slice(0, OFFERED - BIG_THREE.length), ...BIG_THREE, ...trained])].slice(0, OFFERED);
  if (!goal) return { road: null, lifts };
  const road = goalRoad({
    exercise: goal.exercise,
    goalKg: goal.kg,
    rows: await listSetRows(db, { exercise: goal.exercise }),
    weekStartDay: core.weekStartDay,
    date,
    cutStart,
  });
  return { road, lifts: [...new Set([goal.exercise, ...lifts])] };
}
