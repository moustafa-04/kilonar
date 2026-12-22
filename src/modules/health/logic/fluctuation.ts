import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import type { WeighIn } from '../types';

import { KG_PER_SODIUM_MG } from './sodium';
import { KCAL_PER_KG } from './tdee';

/** The line a day is judged against: up to 21 days before it, at least 14 of them spanned. */
const LOOKBACK_DAYS = 21;
const MIN_LOOKBACK_SPAN_DAYS = 14;
const MIN_LOOKBACK_WEIGH_INS = 10;
/** How many earlier days set the normal scatter. */
const NOISE_DAYS = 42;
const MIN_NOISE_SAMPLES = 14;
const DEFAULT_NOISE_KG = 0.4;
const MIN_NOISE_KG = 0.25;
const NOISE_MULTIPLE = 2.2;
const MIN_DEVIATION_KG = 0.6;
/** Once off the line, it stays the same episode until it's clearly back. */
const CONTINUE_SHARE = 0.5;
/** The move from the days just before: a slow drift across the line isn't a jump. */
const SUDDEN_SHARE = 0.5;
const SUDDEN_DAYS = 3;
/** Longer than this and it isn't temporary any more: it's a change in weight. */
export const MAX_EPISODE_DAYS = 7;
/** A gap in weigh-ins this long still continues the same episode. */
const MAX_GAP_DAYS = 2;
/** The history one day's judgement needs: its line, plus the scatter behind it. */
const JUDGING_DAYS = LOOKBACK_DAYS + NOISE_DAYS + MAX_EPISODE_DAYS;

export interface Deviation {
  date: IsoDate;
  weightKg: number;
  /** Where the robust line through the previous 14–21 days puts this day. */
  expectedKg: number;
  /** That line's slope: it's held fixed through an episode, which would otherwise bend it. */
  slopeKgPerDay: number;
  residualKg: number;
  /** The day's own limit: 2.2 × the recent scatter, at least 0.6 kg. */
  limitKg: number;
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** Theil–Sen: the median slope ignores the outliers an ordinary fit would chase. */
export function robustLine(points: readonly { x: number; y: number }[]): { slope: number; intercept: number } {
  const slopes: number[] = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i];
      const b = points[j];
      if (a && b && b.x !== a.x) slopes.push((b.y - a.y) / (b.x - a.x));
    }
  }
  const slope = slopes.length > 0 ? medianOf(slopes) : 0;
  return { slope, intercept: medianOf(points.map((p) => p.y - slope * p.x)) };
}

/** Every weigh-in against the line through the days before it. Early days without enough history are left out. */
export function deviations(weighIns: readonly WeighIn[]): Deviation[] {
  const sorted = [...weighIns].sort((a, b) => (a.date < b.date ? -1 : 1));
  const out: Deviation[] = [];
  const residuals: number[] = [];
  sorted.forEach((w, index) => {
    const oldest = addDays(w.date, -LOOKBACK_DAYS);
    const before: WeighIn[] = [];
    for (let i = index - 1; i >= 0; i--) {
      const earlier = sorted[i];
      if (!earlier || earlier.date < oldest) break;
      before.unshift(earlier);
    }
    const first = before[0];
    if (!first || before.length < MIN_LOOKBACK_WEIGH_INS || daysBetween(first.date, w.date) < MIN_LOOKBACK_SPAN_DAYS) return;

    const line = robustLine(before.map((b) => ({ x: daysBetween(w.date, b.date), y: b.weightKg })));
    const residualKg = w.weightKg - line.intercept;
    const recent = residuals.slice(-NOISE_DAYS);
    const center = medianOf(recent);
    const noise =
      recent.length < MIN_NOISE_SAMPLES
        ? DEFAULT_NOISE_KG
        : Math.max(MIN_NOISE_KG, 1.4826 * medianOf(recent.map((r) => Math.abs(r - center))));
    out.push({
      date: w.date,
      weightKg: w.weightKg,
      expectedKg: line.intercept,
      slopeKgPerDay: line.slope,
      residualKg,
      limitKg: Math.max(MIN_DEVIATION_KG, NOISE_MULTIPLE * noise),
    });
    residuals.push(residualKg);
  });
  return out;
}

export type FluctuationDirection = 'up' | 'down';

export interface Episode {
  from: IsoDate;
  to: IsoDate;
  direction: FluctuationDirection;
  /** The largest distance from the line, kg, positive. */
  peakKg: number;
  /** Distance on the last day, kg, positive. */
  lastKg: number;
  /** The limit it crossed. */
  limitKg: number;
  dates: IsoDate[];
}

/**
 * Sudden moves off the line that came back within a week, or haven't had a
 * week yet. The line is held where it was when the move began: left to follow
 * the days after, it would bend up to a jump that stays and call it "back".
 * A move that stays isn't one of these, whatever caused it: it's a change in weight.
 */
export function episodesOf(devs: readonly Deviation[]): Episode[] {
  const out: Episode[] = [];
  let i = 0;
  while (i < devs.length) {
    const start = devs[i];
    if (!start || Math.abs(start.residualKg) < start.limitKg) {
      i++;
      continue;
    }
    const sign = Math.sign(start.residualKg);
    const offLine = (d: Deviation) => d.weightKg - (start.expectedKg + start.slopeKgPerDay * daysBetween(start.date, d.date));
    const run: Deviation[] = [start];
    let stayed = false;
    let j = i + 1;
    for (; j < devs.length; j++) {
      const next = devs[j];
      const last = run.at(-1);
      if (!next || !last) break;
      const gone = offLine(next);
      const inRun =
        Math.sign(gone) === sign &&
        Math.abs(gone) >= start.limitKg * CONTINUE_SHARE &&
        daysBetween(last.date, next.date) <= MAX_GAP_DAYS;
      if (!inRun) break;
      if (daysBetween(start.date, next.date) + 1 > MAX_EPISODE_DAYS) {
        stayed = true;
        break;
      }
      run.push(next);
    }

    const prior = devs.slice(Math.max(0, i - SUDDEN_DAYS), i).map((d) => d.weightKg);
    const jump = prior.length > 0 ? (start.weightKg - prior.reduce((s, v) => s + v, 0) / prior.length) * sign : Infinity;
    const end = run.at(-1) ?? start;
    if (!stayed && jump >= start.limitKg * SUDDEN_SHARE) {
      out.push({
        from: start.date,
        to: end.date,
        direction: sign > 0 ? 'up' : 'down',
        peakKg: Math.max(...run.map((d) => Math.abs(offLine(d)))),
        lastKg: Math.abs(offLine(end)),
        limitKg: start.limitKg,
        dates: run.map((d) => d.date),
      });
    }
    i = j;
  }
  return out;
}

/** Episodes as far as the data up to `date` shows them. */
export function episodesUpTo(weighIns: readonly WeighIn[], date: IsoDate, from: IsoDate = addDays(date, -JUDGING_DAYS)): Episode[] {
  const oldest = from < addDays(date, -JUDGING_DAYS) ? from : addDays(date, -JUDGING_DAYS);
  return episodesOf(deviations(weighIns.filter((w) => w.date >= oldest && w.date <= date)));
}

/** A weigh-in this old can still mean the episode is going on. */
const ACTIVE_WITHIN_DAYS = 2;

/** The episode under way on `date`, seeing only the data up to then. */
export function episodeOn(weighIns: readonly WeighIn[], date: IsoDate): Episode | null {
  const last = episodesUpTo(weighIns, date).at(-1);
  return last && daysBetween(last.to, date) <= ACTIVE_WITHIN_DAYS ? last : null;
}

/** The target moved the way a temporary move would push it: up on the scale, less food. */
export const pushedByEpisode = (episode: Episode, changeKcal: number) =>
  episode.direction === 'up' ? changeKcal < 0 : changeKcal > 0;

const MIN_REPLAY_WEEKS = 4;

export interface GuardReplay {
  /** Weekly targets that could have been held. */
  weeks: number;
  /** The ones it would have held, with what they would have stayed at. */
  held: { weekStart: IsoDate; episode: Episode; changeKcal: number }[];
  enough: boolean;
}

/** What holding the target through a fluctuation would have changed in the real past weeks. */
export function guardReplay(
  checkIns: readonly { weekStart: IsoDate; kcalTarget: number | null; previousTarget: number | null }[],
  weighIns: readonly WeighIn[],
): GuardReplay {
  const relevant = checkIns.filter((c) => c.kcalTarget !== null && c.previousTarget !== null);
  const held = relevant.flatMap((c) => {
    const changeKcal = (c.kcalTarget ?? 0) - (c.previousTarget ?? 0);
    const episode = episodeOn(weighIns, addDays(c.weekStart, -1));
    return episode && pushedByEpisode(episode, changeKcal) ? [{ weekStart: c.weekStart, episode, changeKcal }] : [];
  });
  return { weeks: relevant.length, held, enough: relevant.length >= MIN_REPLAY_WEEKS };
}

export type Confidence = 'high' | 'medium' | 'low';
export type CauseKind = 'carbs' | 'sodium' | 'gut' | 'dailyNoise' | 'realChange';

export interface FluctuationCause {
  kind: CauseKind;
  confidence: Confidence;
  /** How much of the move this can explain, kg; null when nothing logged can size it. */
  explainsKg: number | null;
}

export interface DayFood {
  kcal: number | null;
  carbsG: number | null;
  sodiumMg: number | null;
}

/** 1 g of glycogen stores about 3 g of water. */
const KG_PER_CARB_G = 4 / 1000;
/** A mixed diet is about 1.7 kcal per gram, so 500 kcal more is about 0.3 kg more in the gut. */
const KG_PER_KCAL_EATEN = 0.3 / 500;
const USUAL_DAYS = 14;
const MIN_USUAL_DAYS = 5;
/** The food behind a morning's weight: the two days before. */
const EFFECT_DAYS = 2;
const STRONG_SHARE = 0.5;
const SOME_SHARE = 0.25;

const rank: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };

/**
 * What could lie behind a move, each with how strongly the data points to it.
 * Each cause is sized in kg from the food actually logged and compared with the
 * move, so nothing is called water by default. "Confidence" is the strength of
 * that evidence, not a probability. Missing data says so instead of guessing.
 */
export function likelyCauses(episode: Episode, food: ReadonlyMap<IsoDate, DayFood>, tdee: number | null): FluctuationCause[] {
  const sign = episode.direction === 'up' ? 1 : -1;
  const moved = episode.peakKg;
  const days = daysBetween(episode.from, episode.to) + 1;
  // A morning's weight can't show that day's food, and today's log may be unfinished.
  const eatenFrom = addDays(episode.from, -EFFECT_DAYS);
  const eatenTo = addDays(episode.to, -1);

  const values = (from: IsoDate, to: IsoDate, field: keyof DayFood): number[] => {
    const out: number[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const value = food.get(d)?.[field];
      if (value !== null && value !== undefined) out.push(value);
    }
    return out;
  };
  /** The food behind the episode against the usual, positive when it pushes the same way as the move. */
  const change = (field: keyof DayFood): number | null => {
    const usual = values(addDays(eatenFrom, -USUAL_DAYS), addDays(eatenFrom, -1), field);
    const recent = values(eatenFrom, eatenTo, field);
    if (usual.length < MIN_USUAL_DAYS || recent.length === 0) return null;
    return Math.max(...recent.map((v) => v * sign)) - medianOf(usual) * sign;
  };

  const causes: FluctuationCause[] = [];
  const add = (kind: CauseKind, field: keyof DayFood, kgPerUnit: number, ifNoData: boolean, ifWeak: boolean) => {
    const delta = change(field);
    if (delta === null) {
      if (ifNoData) causes.push({ kind, confidence: 'low', explainsKg: null });
      return;
    }
    const kg = Math.max(0, delta) * kgPerUnit;
    if (kg / moved >= STRONG_SHARE) causes.push({ kind, confidence: 'high', explainsKg: kg });
    else if (kg / moved >= SOME_SHARE) causes.push({ kind, confidence: 'medium', explainsKg: kg });
    else if (ifWeak) causes.push({ kind, confidence: 'low', explainsKg: kg });
  };
  add('carbs', 'carbsG', KG_PER_CARB_G, false, false);
  add('sodium', 'sodiumMg', KG_PER_SODIUM_MG, true, false);
  // Bowel movements are never logged, so the gut always stays possible.
  add('gut', 'kcal', KG_PER_KCAL_EATEN, true, true);

  causes.push({
    kind: 'dailyNoise',
    confidence: days === 1 && moved < episode.limitKg * 1.5 ? 'high' : days <= 2 ? 'medium' : 'low',
    explainsKg: null,
  });

  // Fat or muscle can only come from energy: at most everything eaten beyond the burn.
  if (tdee !== null) {
    const kg = Math.max(0, values(eatenFrom, eatenTo, 'kcal').reduce((s, k) => s + (k - tdee) * sign, 0) / KCAL_PER_KG);
    const share = kg / moved;
    causes.push({
      kind: 'realChange',
      confidence: share >= STRONG_SHARE ? 'high' : share >= SOME_SHARE || days >= MAX_EPISODE_DAYS - 2 ? 'medium' : 'low',
      explainsKg: kg,
    });
  }
  return causes.sort((a, b) => rank[a.confidence] - rank[b.confidence]);
}

const AVERAGE_DAYS = 7;
const MIN_AVERAGE_WEIGH_INS = 4;

export interface WeekVsTrend {
  /** The last 7 days' average. */
  averageKg: number;
  /** Where the 14–21 days before them were heading, for the same days. */
  expectedKg: number;
  gapKg: number;
  /** The slope of those days. */
  kgPerWeek: number;
}

/** This week's average against where the 14–21 days before it were heading. */
export function weekVsTrend(weighIns: readonly WeighIn[], date: IsoDate): WeekVsTrend | null {
  const weekFrom = addDays(date, -(AVERAGE_DAYS - 1));
  const week = weighIns.filter((w) => w.date >= weekFrom && w.date <= date);
  const before = weighIns.filter((w) => w.date < weekFrom && w.date >= addDays(weekFrom, -LOOKBACK_DAYS));
  const first = before[0];
  if (week.length < MIN_AVERAGE_WEIGH_INS || before.length < MIN_LOOKBACK_WEIGH_INS || !first) return null;
  if (daysBetween(first.date, weekFrom) < MIN_LOOKBACK_SPAN_DAYS) return null;
  const line = robustLine(before.map((w) => ({ x: daysBetween(weekFrom, w.date), y: w.weightKg })));
  const averageKg = week.reduce((s, w) => s + w.weightKg, 0) / week.length;
  const expectedKg = week.reduce((s, w) => s + line.intercept + line.slope * daysBetween(weekFrom, w.date), 0) / week.length;
  return { averageKg, expectedKg, gapKg: averageKg - expectedKg, kgPerWeek: line.slope * 7 };
}
