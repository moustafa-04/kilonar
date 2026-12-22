import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { getCurrentTarget, recalculateCheckIn } from './checkin';
import { dueSteps, type PhaseTimeline, phaseTimeline, planSteps, type PlanStep, stepWeeks } from './logic/phase-plan';
import { programOn } from './logic/program';
import { stepName } from './phase-plan-text';
import { latestWeightOnOrBefore } from './repo/daily-log-repo';
import { listPlannedPhases, markPhaseStarted, movePhaseStart, saveProgramRamp, setPhaseEnd } from './repo/phase-plan-repo';
import { getCurrentProgram, listPrograms, startProgram } from './repo/programs-repo';
import { healthSettings } from './settings';
import { loadWeightOverview } from './weight-overview';

/** The trend weight the day before `date` (a fresh start weight), else the last weigh-in. */
async function startWeight(db: Db, date: IsoDate): Promise<number | null> {
  const overview = await loadWeightOverview(db, addDays(date, -1));
  const kg = overview.trend.at(-1)?.trendKg ?? (await latestWeightOnOrBefore(db, date));
  return kg === null ? null : Math.round(kg * 10) / 10;
}

/**
 * Starts every plan step whose day has come, in order, as the running program
 * (the one before ends the day before): a phase, or maintenance in a gap.
 * Each reaches its calories over a few days from the target before it. Then
 * recomputes this week's target so the new step counts from today. Runs on
 * every launch; returns how many started. Without any weight, nothing can.
 */
export async function applyDuePhases(db: Db, date: IsoDate): Promise<number> {
  const phases = await listPlannedPhases(db);
  const due = dueSteps(phases, date);
  if (due.length === 0) return 0;
  const { phaseRampDays } = await healthSettings.load(db);

  let started = 0;
  for (const step of due) {
    const weightKg = await startWeight(db, step.startDate);
    if (weightKg === null) break;
    const before = programOn(await listPrograms(db), addDays(step.startDate, -1));
    const fromKcal = await getCurrentTarget(db, step.startDate);
    const programId = await startProgram(db, {
      name: stepName(step),
      type: step.type,
      startDate: step.startDate,
      startWeightKg: weightKg,
      rateMinPct: step.rateMinPct,
      rateMaxPct: step.rateMaxPct,
      plannedWeeks: stepWeeks(step),
      goalWeightKg: null,
      // A bulk after a bulk keeps its body-fat limit.
      goalBfPct: step.type === 'bulk' && before?.type === 'bulk' ? before.goalBfPct : null,
      notes: null,
    });
    await markPhaseStarted(db, step.phase.id, programId, step.kind);
    if (fromKcal !== null) await saveProgramRamp(db, { programId, fromKcal, days: phaseRampDays });
    started++;
  }
  if (started > 0) await recalculateCheckIn(db, date);
  return started;
}

export async function loadPhasePlan(db: Db, date: IsoDate): Promise<PhaseTimeline> {
  const [phases, program] = await Promise.all([listPlannedPhases(db), getCurrentProgram(db)]);
  return phaseTimeline(phases, program, date);
}

/**
 * Brings the next step forward to tomorrow, by choice (the fat limit
 * reached before the bulk's end). A gap starts by ending the running phase
 * today; a phase moves its first day. Returns the step brought forward.
 */
export async function advanceNextStep(db: Db, date: IsoDate): Promise<PlanStep | null> {
  const plan = await loadPhasePlan(db, date);
  const next = plan.next?.step;
  const tomorrow = addDays(date, 1);
  if (!next || next.startDate <= tomorrow) return null;
  const running = plan.current?.step?.kind === 'phase' ? plan.current.step.phase : null;
  if (next.kind === 'gap') {
    if (next.phase.programId === null) return null;
    await setPhaseEnd(db, next.phase.id, date);
  } else {
    // The running phase ends today, with no gap left before the next one.
    if (running && running.endDate !== null) await setPhaseEnd(db, running.id, null);
    await movePhaseStart(db, next.phase.id, tomorrow);
  }
  const steps = planSteps(await listPlannedPhases(db));
  return steps.find((s) => s.startDate === tomorrow) ?? null;
}

export interface PhaseStrip {
  /** The running phase's name. */
  name: string;
  /** The next step, and in how many days (0: today). */
  next: { name: string; startsIn: number } | null;
}

/** For the main screen: the phase now and the countdown to the next; null without a plan. */
export async function loadPhaseStrip(db: Db, date: IsoDate): Promise<PhaseStrip | null> {
  const plan = await loadPhasePlan(db, date);
  if (!plan.current || (!plan.current.step && !plan.next)) return null;
  return {
    name: plan.current.program.name,
    next: plan.next ? { name: stepName(plan.next.step), startsIn: plan.next.startsIn } : null,
  };
}
