import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import type { AppModule, QuickLog, QuickLogState } from '@/core/modules/types';
import { type Feature, isShown } from '@/core/settings/core-settings';

export interface QuickLogNow {
  log: QuickLog;
  state: QuickLogState;
}

export const quickLogsOf = (modules: readonly AppModule[], features: readonly Feature[]): QuickLog[] =>
  modules
    .filter((m) => isShown(m, features))
    .flatMap((m) => m.quickLogs ?? [])
    .filter((l) => isShown(l, features))
    .sort((a, b) => a.order - b.order);

/** Where each thing to log stands on `date`, in order; those with nothing to show are left out. */
export async function loadQuickLogs(db: Db, logs: readonly QuickLog[], date: IsoDate): Promise<QuickLogNow[]> {
  const states = await Promise.all(logs.map((log) => log.load(db, date)));
  return logs.flatMap((log, i) => {
    const state = states[i];
    return state ? [{ log, state }] : [];
  });
}

/** What the sheet offers: everything that can be written down by hand. */
export const loggable = (logs: readonly QuickLog[]): QuickLog[] => logs.filter((l) => l.Form || l.toggle || (l.href && !l.auto));

/** Tables whose changes move a plate. */
export const quickLogTables = (logs: readonly QuickLog[]): string[] => [...new Set(logs.flatMap((l) => l.tables))];

/** Plates on the bar, out of those and the ones still to be logged by hand: what comes in by itself never keeps the bar from being full. */
export function barCount(plates: readonly QuickLogNow[]): { on: number; all: number } {
  const on = plates.filter((p) => p.state.status === 'logged').length;
  return { on, all: on + plates.filter((p) => p.state.status === 'open').length };
}
