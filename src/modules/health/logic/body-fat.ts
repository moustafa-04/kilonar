import type { Sex } from '../settings';
import type { Measurement } from '../types';

/** What the US Navy formula reads: the hip only counts for women. */
export interface Tape {
  sex: Sex;
  heightCm: number;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
}

/** The parts of one day's measurement the formula reads. */
export const tapeOf = (m: Measurement) => ({ waistCm: m.waistCm, neckCm: m.neckCm, hipCm: m.hipCm ?? null });

const NAVY: Record<Sex, { base: number; girth: number; height: number }> = {
  male: { base: 1.0324, girth: 0.19077, height: 0.15456 },
  female: { base: 1.29579, girth: 0.35004, height: 0.221 },
};

/** What is added to the waist: the neck taken off, and a woman's hip put on; null when one wasn't measured. */
function besideWaist({ sex, neckCm, hipCm }: Pick<Tape, 'sex' | 'neckCm' | 'hipCm'>): number | null {
  if (neckCm === null) return null;
  if (sex === 'male') return -neckCm;
  return hipCm === null ? null : hipCm - neckCm;
}

/**
 * US Navy body-fat estimate (metric):
 * men   495 / (1.0324 − 0.19077·log10(waist − neck) + 0.15456·log10(height)) − 450,
 * women 495 / (1.29579 − 0.35004·log10(waist + hip − neck) + 0.221·log10(height)) − 450.
 */
export function navyBodyFatPct(tape: Tape): number | null {
  const beside = besideWaist(tape);
  if (tape.waistCm === null || beside === null || tape.waistCm + beside <= 0 || tape.heightCm <= 0) return null;
  const { base, girth, height } = NAVY[tape.sex];
  return 495 / (base - girth * Math.log10(tape.waistCm + beside) + height * Math.log10(tape.heightCm)) - 450;
}

/** The waist at which the same formula gives `bodyFatPct`, the rest of the tape as it is. */
export function navyWaistCm(bodyFatPct: number, tape: Omit<Tape, 'waistCm'>): number | null {
  const beside = besideWaist(tape);
  if (beside === null) return null;
  const { base, girth, height } = NAVY[tape.sex];
  return 10 ** ((base + height * Math.log10(tape.heightCm) - 495 / (bodyFatPct + 450)) / girth) - beside;
}
