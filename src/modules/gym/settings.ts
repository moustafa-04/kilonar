import { defineSettings } from '@/core/settings/define-settings';

import type { ImportSummary } from './hevy/import';

/** How the weight of two dumbbells is written down: one of them, or both together. */
export type DumbbellLogging = 'each' | 'both';

export const gymSettings = defineSettings('gym', {
  /** What the last Hevy import did; null before the first one. */
  lastImport: null as ImportSummary | null,
  dumbbells: 'each' as DumbbellLogging,
  /** The lift and the weight being worked towards; null until chosen. */
  strengthGoal: null as { exercise: string; kg: number } | null,
});
