import type { IsoDate } from '@/core/dates';

export type ProgramType = 'cut' | 'bulk' | 'maintain';

export interface Program {
  id: number;
  name: string;
  type: ProgramType;
  startDate: IsoDate;
  startWeightKg: number;
  /** Target band, signed % of body weight per week. */
  rateMinPct: number;
  rateMaxPct: number;
  endDate: IsoDate | null;
  goalWeightKg: number | null;
  goalBfPct: number | null;
  plannedWeeks: number | null;
  notes: string | null;
}

export interface WeighIn {
  date: IsoDate;
  weightKg: number;
}

/** How the belly was when the waist was measured: bloated readings stay out of the limit checks. */
export type WaistState = 'relaxed' | 'bloated';

/** Why a day's weight and waist can't be trusted, as entered by hand. */
export const UNRELIABLE_REASONS = ['sick', 'bloated', 'salty', 'poorSleep'] as const;
export type UnreliableReason = (typeof UNRELIABLE_REASONS)[number];

/** Whether a weight or a waist was taken before or after that day's bathroom visit. Null everywhere: unknown. */
export type BowelState = 'before' | 'after';

export interface Measurement {
  date: IsoDate;
  waistCm: number | null;
  /** Only women's body fat needs it. */
  hipCm?: number | null;
  /** Null: not given (measured before it was asked, or left out). */
  waistState?: WaistState | null;
  /** The bathroom before or after the tape; null is unknown. */
  bowelState?: BowelState | null;
  neckCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  calfCm: number | null;
}

export type MeasurementField = Exclude<keyof Measurement, 'date' | 'waistState' | 'bowelState'>;

/** Display order: waist first, it matters most. */
export const MEASUREMENT_FIELDS: readonly MeasurementField[] = ['waistCm', 'neckCm', 'hipCm', 'chestCm', 'armCm', 'thighCm', 'calfCm'];

/** The parts asked for: the hip only of women, whose body fat needs it. */
export const fieldsFor = (sex: 'male' | 'female'): MeasurementField[] => MEASUREMENT_FIELDS.filter((f) => f !== 'hipCm' || sex === 'female');

/** The bathroom visit against the morning's weigh-in. */
export const VISIT_TIMES = ['beforeWeighing', 'afterWeighing'] as const;
export type VisitTime = (typeof VISIT_TIMES)[number];

export const CONSISTENCIES = ['hard', 'normal', 'soft'] as const;
export type Consistency = (typeof CONSISTENCIES)[number];


/** Foods often blamed for bloating, ticked by hand for the day. */
export const DIGESTION_TAGS = ['legumes', 'lactose', 'fried', 'onionGarlic', 'wheat', 'restaurant', 'spicy', 'other'] as const;
export type DigestionTag = (typeof DIGESTION_TAGS)[number];

export type TrialVerdict = 'waiting' | 'helps' | 'noClear' | 'worse';

export interface DigestionDay {
  date: IsoDate;
  /** 0 (none) to 5 (severe); null when not given. */
  bloat: number | null;
  /** Went to the bathroom. Null is unknown, never "no". */
  bowel: boolean | null;
  /** The rest only goes with a visit; each may be left out. */
  visit: VisitTime | null;
  consistency: Consistency | null;
  /** Felt completely empty after. */
  complete: boolean | null;
  tags: DigestionTag[];
  /** What "other" was, in the person's own words; null when not given. */
  otherText: string | null;
  /** Supplements taken that day: name → how many. */
  supplements: Record<string, number>;
}

/**
 * What a planned phase is: a bulk, a cut, maintenance, a diet break (travelling:
 * no calorie counting, only protein and steps) or the gradual return after it
 * (maintenance calories, counting again).
 */
export const PHASE_KINDS = ['bulk', 'cut', 'maintain', 'dietBreak', 'return'] as const;
export type PhaseKind = (typeof PHASE_KINDS)[number];

/** The program type each kind runs as. */
export const PROGRAM_TYPE_OF: Record<PhaseKind, ProgramType> = {
  bulk: 'bulk',
  cut: 'cut',
  maintain: 'maintain',
  dietBreak: 'maintain',
  return: 'maintain',
};

/**
 * A phase planned ahead with its dates. It becomes the running program on its
 * start day; its calories reach the new target over a few days.
 */
export interface PlannedPhase {
  id: number;
  name: string;
  kind: PhaseKind;
  startDate: IsoDate;
  /** Its last day; null runs it until the next phase starts. */
  endDate: IsoDate | null;
  /** Target band, signed % of body weight per week. */
  rateMinPct: number;
  rateMaxPct: number;
  /** The program it became once started; null while it's ahead. */
  programId: number | null;
  /** Between its end and the next phase: the maintenance program that filled the gap, once started. */
  gapProgramId: number | null;
}
