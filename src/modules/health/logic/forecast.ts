import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { Program, ProgramType } from '../types';

import { navyBodyFatPct, navyWaistCm } from './body-fat';
import { projectWeight, weeksToReach } from './projection';

/** Past two years a date says nothing: the pace will have changed long before. */
export const MAX_FORECAST_WEEKS = 104;
/** A waist change read over less than 4 weeks is mostly tape error. */
const ROUGH_WAIST_DAYS = 28;

/** When something is reached at the current pace. */
export type Arrival =
  | { kind: 'reached' }
  | { kind: 'on'; date: IsoDate; weeks: number }
  /** Not moving toward it, or more than two years away. */
  | { kind: 'never' };

function arrivalIn(date: IsoDate, weeks: number | null): Arrival {
  if (weeks === null || weeks > MAX_FORECAST_WEEKS) return { kind: 'never' };
  return { kind: 'on', date: addDays(date, Math.round(weeks * 7)), weeks };
}

/** When the trend reaches `goalKg` at a steady % of body weight per week. `rising`: the goal is above the start. */
export function weightArrival(fromKg: number, goalKg: number, ratePctPerWeek: number, rising: boolean, date: IsoDate): Arrival {
  if (rising ? fromKg >= goalKg : fromKg <= goalKg) return { kind: 'reached' };
  return arrivalIn(date, weeksToReach(fromKg, goalKg, ratePctPerWeek));
}

export interface WeightForecast {
  /** Trend weight today. */
  fromKg: number;
  /** The actual pace, % of body weight per week; null without a week of fresh weigh-ins. */
  ratePct: number | null;
  /** At the program's planned end: at the current pace, and at the two ends of its band. */
  end: { date: IsoDate; currentKg: number | null; minKg: number; maxKg: number } | null;
  /** The goal weight: at the current pace, and at the two ends of the band (earlier first). */
  goal: { weightKg: number; current: Arrival | null; band: [Arrival, Arrival] } | null;
}

export function weightForecast(input: {
  program: Pick<Program, 'startWeightKg' | 'rateMinPct' | 'rateMaxPct' | 'goalWeightKg'>;
  endDate: IsoDate | null;
  fromKg: number;
  ratePct: number | null;
  date: IsoDate;
}): WeightForecast {
  const { program, endDate, fromKg, ratePct, date } = input;
  const weeksLeft = endDate !== null && endDate > date ? daysBetween(date, endDate) / 7 : null;
  const goalKg = program.goalWeightKg;
  const rising = goalKg !== null && goalKg >= program.startWeightKg;
  const arrival = (rate: number) => weightArrival(fromKg, goalKg ?? fromKg, rate, rising, date);
  const band = [arrival(program.rateMinPct), arrival(program.rateMaxPct)].sort(
    (a, b) => (a.kind === 'on' ? a.weeks : Infinity) - (b.kind === 'on' ? b.weeks : Infinity),
  ) as [Arrival, Arrival];

  return {
    fromKg,
    ratePct,
    end:
      endDate !== null && weeksLeft !== null
        ? {
            date: endDate,
            currentKg: ratePct === null ? null : projectWeight(fromKg, ratePct, weeksLeft),
            minKg: projectWeight(fromKg, program.rateMinPct, weeksLeft),
            maxKg: projectWeight(fromKg, program.rateMaxPct, weeksLeft),
          }
        : null,
    goal: goalKg === null ? null : { weightKg: goalKg, current: ratePct === null ? null : arrival(ratePct), band },
  };
}

export interface FatForecast {
  /** The latest waist measurement, and the body fat it gives (US Navy). */
  date: IsoDate;
  waistCm: number;
  pct: number;
  /** How fast the waist is changing; null without two measurements at least 2 weeks apart. */
  waistCmPerMonth: number | null;
  /** The waist pace comes from under 4 weeks: a first guess. */
  rough: boolean;
  /** Body fat at the program's planned end, the waist changing as it does now. */
  endPct: number | null;
  /** In a bulk the body fat to stop at, in a cut the one to reach; `arrival` is null without a waist pace. */
  limit: { pct: number; waistCm: number; arrival: Arrival | null } | null;
}

/**
 * Body fat ahead, from the waist alone: it keeps changing at its current pace
 * and the rest stays as it is. Null when the Navy formula has nothing to work on.
 */
export function fatForecast(input: {
  programType: ProgramType;
  goalBfPct: number | null;
  endDate: IsoDate | null;
  date: IsoDate;
  heightCm: number;
  sex: 'male' | 'female';
  waist: { date: IsoDate; cm: number };
  neckCm: number;
  /** Women only (see navyBodyFatPct). */
  hipCm: number | null;
  /** The waist's change and the days it was measured over (see compositionCheck). */
  pace: { cmPerMonth: number; days: number } | null;
}): FatForecast | null {
  const { waist, pace, date, endDate } = input;
  const tape = { sex: input.sex, heightCm: input.heightCm, neckCm: input.neckCm, hipCm: input.hipCm };
  const bodyFat = (waistCm: number) => navyBodyFatPct({ ...tape, waistCm });
  const pct = bodyFat(waist.cm);
  if (pct === null) return null;
  const cmPerDay = pace === null ? null : pace.cmPerMonth / 30;

  let limit: FatForecast['limit'] = null;
  const limitWaist = input.goalBfPct === null ? null : navyWaistCm(input.goalBfPct, tape);
  if (input.goalBfPct !== null && limitWaist !== null && input.programType !== 'maintain') {
    const rising = input.programType === 'bulk';
    let arrival: Arrival | null = null;
    if (rising ? pct >= input.goalBfPct : pct <= input.goalBfPct) arrival = { kind: 'reached' };
    else if (cmPerDay !== null) {
      const days = cmPerDay === 0 ? -1 : (limitWaist - waist.cm) / cmPerDay;
      // Counted from the measurement; a date already behind means about now.
      const fromToday = days > 0 ? Math.max(0, daysBetween(date, addDays(waist.date, Math.round(days)))) : null;
      arrival = arrivalIn(date, fromToday === null ? null : fromToday / 7);
    }
    limit = { pct: input.goalBfPct, waistCm: limitWaist, arrival };
  }

  return {
    date: waist.date,
    waistCm: waist.cm,
    pct,
    waistCmPerMonth: pace?.cmPerMonth ?? null,
    rough: pace !== null && pace.days < ROUGH_WAIST_DAYS,
    endPct: cmPerDay !== null && endDate !== null && endDate > date ? bodyFat(waist.cm + cmPerDay * daysBetween(waist.date, endDate)) : null,
    limit,
  };
}

export type StopKind = 'fat' | 'goal' | 'end';

/** What the program runs into first at the current pace. */
export interface FirstStop {
  what: StopKind;
  /** null: already there. */
  date: IsoDate | null;
  /** Trend weight on that day at the current pace; null without a pace. */
  weightKg: number | null;
}

/** The earliest of: the body-fat limit, the goal weight, the planned end. Already-reached ones come first. */
export function firstStop(weight: WeightForecast, fat: FatForecast | null, date: IsoDate): FirstStop | null {
  const stops: { what: StopKind; date: IsoDate | null }[] = [];
  const add = (what: StopKind, arrival: Arrival | null | undefined) => {
    if (arrival?.kind === 'reached') stops.push({ what, date: null });
    if (arrival?.kind === 'on') stops.push({ what, date: arrival.date });
  };
  add('fat', fat?.limit?.arrival);
  add('goal', weight.goal?.current);
  if (weight.end) stops.push({ what: 'end', date: weight.end.date });
  // Stable: with equal dates the order above holds.
  const first = stops.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0];
  if (!first) return null;

  const weightKg =
    first.what === 'goal' && weight.goal
      ? weight.goal.weightKg
      : first.date === null
        ? weight.fromKg
        : weight.ratePct === null
          ? null
          : projectWeight(weight.fromKg, weight.ratePct, daysBetween(date, first.date) / 7);
  return { ...first, weightKg };
}
