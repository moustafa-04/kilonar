import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import { type PhaseKind, type PlannedPhase, type Program, PROGRAM_TYPE_OF, type ProgramType } from '../types';

import { bandFromInput, DEFAULT_RATES } from './projection';
import { PHASE_RULES } from './rules';

/** From this many days ahead, the next phase reaches the morning brief. */
export const PHASE_BRIEF_DAYS = PHASE_RULES.briefDays;

const byStart = (a: { startDate: IsoDate }, b: { startDate: IsoDate }) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0);

/** A phase that hasn't begun: it can still be changed or removed. */
export const isAhead = (p: PlannedPhase) => p.programId === null;

/** Maintenance kinds keep the maintenance band, whatever was typed. */
export function bandFor(kind: PhaseKind, low: number, high: number): { rateMinPct: number; rateMaxPct: number } {
  const type = PROGRAM_TYPE_OF[kind];
  if (type === 'maintain' && kind !== 'maintain') return bandFromInput('maintain', 0, DEFAULT_RATES.maintain.high);
  return bandFromInput(type, low, high);
}

/** One program the plan starts: a phase, or maintenance in a gap between two (or after the last). */
export interface PlanStep {
  kind: 'phase' | 'gap';
  /** The phase itself, or for a gap the phase it follows. */
  phase: PlannedPhase;
  phaseKind: PhaseKind;
  type: ProgramType;
  startDate: IsoDate;
  /** Its last day; null when open-ended. */
  endDate: IsoDate | null;
  rateMinPct: number;
  rateMaxPct: number;
  /** The program it became; null while ahead. */
  programId: number | null;
}

/**
 * The plan as the programs it starts, in order. A phase runs to its own last
 * day or, without one, until the next phase; a gap after a phase's last day
 * (or after the last phase) is maintenance.
 */
export function planSteps(phases: readonly PlannedPhase[]): PlanStep[] {
  const sorted = [...phases].sort(byStart);
  return sorted.flatMap((phase, i): PlanStep[] => {
    const next = sorted[i + 1];
    const untilNext = next ? addDays(next.startDate, -1) : null;
    const endDate = phase.endDate !== null && (untilNext === null || phase.endDate < untilNext) ? phase.endDate : untilNext;
    const main: PlanStep = {
      kind: 'phase',
      phase,
      phaseKind: phase.kind,
      type: PROGRAM_TYPE_OF[phase.kind],
      startDate: phase.startDate,
      endDate,
      rateMinPct: phase.rateMinPct,
      rateMaxPct: phase.rateMaxPct,
      programId: phase.programId,
    };
    if (phase.endDate === null || (untilNext !== null && phase.endDate >= untilNext)) return [main];
    const maintenance = bandFromInput('maintain', 0, DEFAULT_RATES.maintain.high);
    return [
      main,
      {
        kind: 'gap',
        phase,
        phaseKind: 'maintain',
        type: 'maintain',
        startDate: addDays(phase.endDate, 1),
        endDate: untilNext,
        ...maintenance,
        programId: phase.gapProgramId,
      },
    ];
  });
}

/** How many weeks the step lasts, rounded up (a program's planned length); null when open. */
export function stepWeeks(step: Pick<PlanStep, 'startDate' | 'endDate'>): number | null {
  return step.endDate === null ? null : Math.max(1, Math.ceil((daysBetween(step.startDate, step.endDate) + 1) / 7));
}

/** Steps whose day has come and that haven't started yet, oldest first. */
export function dueSteps(phases: readonly PlannedPhase[], date: IsoDate): PlanStep[] {
  return planSteps(phases).filter((s) => s.programId === null && s.startDate <= date);
}

export interface PhaseTimeline {
  /** The running program, the plan step it came from (if any), and when it ends. */
  current: {
    program: Program;
    step: PlanStep | null;
    endDate: IsoDate | null;
    /** Days left, today included. */
    daysLeft: number | null;
  } | null;
  /** The next step to start, and in how many days (0: today). */
  next: { step: PlanStep; startsIn: number } | null;
  /** Steps still ahead, in order. */
  upcoming: PlanStep[];
}

/**
 * Where the plan stands on `date`: the running program ends the day before
 * the next step (or at its own planned length without one), then each step
 * follows the other.
 */
export function phaseTimeline(phases: readonly PlannedPhase[], program: Program | null, date: IsoDate): PhaseTimeline {
  const steps = planSteps(phases);
  const upcoming = steps.filter((s) => s.programId === null && s.startDate >= date);
  const first = upcoming[0];
  const next = first ? { step: first, startsIn: daysBetween(date, first.startDate) } : null;

  let current: PhaseTimeline['current'] = null;
  if (program) {
    const planned = program.plannedWeeks === null ? null : addDays(program.startDate, program.plannedWeeks * 7 - 1);
    const endDate = first ? addDays(first.startDate, -1) : planned;
    current = {
      program,
      step: steps.find((s) => s.programId === program.id) ?? null,
      endDate,
      daysLeft: endDate === null ? null : Math.max(0, daysBetween(date, endDate) + 1),
    };
  }
  return { current, next, upcoming };
}

/**
 * Today's reference calories while a new phase settles in: from the target
 * before it to the new one in equal steps, reaching it on the last ramp day.
 */
export function rampedKcal(ramp: { fromKcal: number; days: number; startDate: IsoDate }, targetKcal: number, date: IsoDate): number {
  const day = daysBetween(ramp.startDate, date) + 1;
  if (day >= ramp.days || day < 1) return targetKcal;
  return ramp.fromKcal + ((targetKcal - ramp.fromKcal) * day) / ramp.days;
}

export type PhaseDraft = Omit<PlannedPhase, 'id' | 'programId' | 'gapProgramId'>;
