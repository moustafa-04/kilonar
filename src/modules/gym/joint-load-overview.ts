import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { type JointRadar, jointRadar } from './logic/joint-load';
import { listSetRows } from './repo/gym-repo';

/** 8 weeks of reference, each set's intensity against the 8 weeks before it, and the 7 days of decay. */
const LOAD_DAYS = 56 + 56 + 7;

export async function loadJointRadar(db: Db, date: IsoDate, now: Date = new Date()): Promise<JointRadar> {
  return jointRadar(await listSetRows(db, { from: addDays(date, -LOAD_DAYS) }), date, now);
}
