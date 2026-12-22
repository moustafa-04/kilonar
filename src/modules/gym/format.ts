import { formatDecimal, listText } from '@/core/i18n/format';
import type { PillTone } from '@/core/ui/pill';

import { exerciseLabel } from './catalog';
import type { WorkSet } from './logic/progression';
import type { ProgressStatus } from './logic/strength';
import { gymText } from './strings';

/** Left-to-right mark: "100×12" and lists of sets read the same way inside Arabic text. */
const LRM = '\u200e';

export const STATUS_TONES: Record<ProgressStatus, PillTone> = {
  progress: 'success',
  plateau: 'warning',
  notEnoughData: 'neutral',
  inactive: 'neutral',
};

/** What a kind of workout is called where it needs a name; '' is a workout without one. */
export const variantLabel = (variant: string) => (variant === '' ? gymText.noVariant : variant);

/** An exercise with the workout it belongs to, when that has a name: "Lat Pulldown, Pull day". */
export const seriesLabel = (s: { exercise: string; variant: string }) => listText([exerciseLabel(s.exercise), s.variant]);

export const formatE1rm = (kg: number) => formatDecimal(kg, 0, 1);

/** e.g. "100×12": Western digits, safe inside RTL text. */
export const formatTopSet = (weightKg: number, reps: number) => `${LRM}${formatDecimal(weightKg, 0, 2)}×${reps}`;

/** A target: "82.5×8", or "×12" where the body is the load. */
export const formatTarget = (s: WorkSet) =>
  s.weightKg !== null && s.weightKg > 0 && s.reps !== null ? formatTopSet(s.weightKg, s.reps) : `${LRM}×${s.reps ?? '-'}`;

/** A session's sets on one line, in the order they were done. */
export const formatSets = (sets: readonly string[]) => LRM + sets.join('  ');

export const openExercise = (name: string) => ({ pathname: '/exercise' as const, params: { name } });
