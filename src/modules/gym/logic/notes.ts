import type { IsoDate } from '@/core/dates';
import type { DayReadiness } from '@/core/modules/types';

/** Which training notes are about effort, and when the day's sleep or heart rate explains them. */
export const NOTE_RULES = {
  /** How far back notes are read, and how many are shown. */
  days: 365,
  shown: 5,
  /** Notes about effort, pain or tiredness (Arabic and English); seat settings and plate counts aren't. */
  // Not a bare "الم": that's every word starting with "ال" + م (المقعد).
  effort: /صعب|تعب|ثقيل|إصاب|اصاب|وجع|ألم|مرهق|ضعيف|hard|tough|tired|heavy|pain|injur|sore|weak|exhaust/i,
  /** Sleep this much under your normal, or resting HR this much over it, points at recovery. */
  sleepShortMin: -45,
  rhrHighBpm: 3,
} as const;

export interface TrainingNote {
  date: IsoDate;
  /** The workout's title. */
  title: string;
  /** Null for a note on the whole workout. */
  exercise: string | null;
  text: string;
}

export type NoteCause = 'recovery' | 'training' | 'unknown';

export const isEffortNote = (text: string) => NOTE_RULES.effort.test(text);

/**
 * "Hard today": the night or the training? Short sleep or a raised resting
 * HR that day says recovery; both normal says the training itself.
 */
export function noteCause(readiness: DayReadiness | null): NoteCause {
  if (!readiness || (readiness.sleepDeltaMin === null && readiness.rhrDelta === null)) return 'unknown';
  if ((readiness.sleepDeltaMin ?? 0) <= NOTE_RULES.sleepShortMin || (readiness.rhrDelta ?? 0) >= NOTE_RULES.rhrHighBpm) return 'recovery';
  return 'training';
}
