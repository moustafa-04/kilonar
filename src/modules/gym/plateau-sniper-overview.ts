import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { loadFuelCheck } from '@/core/modules/active-modules';
import type { FuelCheck } from '@/core/modules/types';

import { type Diagnosis, diagnose, findPlateaus, type Plateau } from './logic/plateau-sniper';
import { buildSessions } from './logic/strength';
import { listSetRows } from './repo/gym-repo';

export interface DiagnosedPlateau {
  plateau: Plateau;
  check: FuelCheck | null;
  diagnosis: Diagnosis;
}

export interface PlateauSniper {
  /** Main exercises checked: done 4 times or more in the last 8 weeks, the latest within 3 weeks. */
  checked: number;
  plateaus: DiagnosedPlateau[];
}

/** The fuel and recovery of the stalled stretch start this long before its first session. */
const LEAD_IN_DAYS = 3;

export async function loadPlateauSniper(db: Db, date: IsoDate): Promise<PlateauSniper> {
  const sessions = buildSessions(await listSetRows(db, { from: addDays(date, -56) }));
  const plateaus = findPlateaus(sessions, date);
  const checks = await Promise.all(plateaus.map((p) => loadFuelCheck(db, addDays(p.from, -LEAD_IN_DAYS), p.to)));
  const recent = new Set(
    sessions.filter((s) => s.bestE1rm !== null && s.date >= addDays(date, -20)).map((s) => `${s.exercise}|${s.variant}`),
  );
  const counts = new Map<string, number>();
  for (const s of sessions) if (s.bestE1rm !== null) counts.set(`${s.exercise}|${s.variant}`, (counts.get(`${s.exercise}|${s.variant}`) ?? 0) + 1);
  return {
    checked: [...counts].filter(([key, n]) => n >= 4 && recent.has(key)).length,
    plateaus: plateaus.map((plateau, i) => ({ plateau, check: checks[i] ?? null, diagnosis: diagnose(plateau, checks[i] ?? null) })),
  };
}
