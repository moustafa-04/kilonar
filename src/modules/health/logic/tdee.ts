import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import { type TrendPoint, trendOn } from './trend';

/** Energy in one kg of body weight change. */
export const KCAL_PER_KG = 7700;

/**
 * Days after a program starts that energy balance can't use. When intake
 * changes, glycogen, water and gut content move the scale 1–2 kg within
 * about two weeks at almost no energy cost. Counted at 7700 kcal/kg, that
 * jump makes a new bulk look like a tiny TDEE (and a new cut like a huge one).
 */
export const PROGRAM_TRANSITION_DAYS = 14;

/** The first day energy balance may use: after the current program's transition. */
export function settledFrom(programStart: IsoDate | null | undefined): IsoDate | undefined {
  return programStart ? addDays(programStart, PROGRAM_TRANSITION_DAYS) : undefined;
}

export type TdeeConfidence = 'high' | 'medium' | 'insufficient';

/** Why an estimate is blocked or less trustworthy; shown as sentences. */
export type DataIssue =
  /** Blocks: too soon after the program started. */
  | 'transition'
  /** Blocks: under 14 logged days, or under 70% of the window. */
  | 'fewFoodDays'
  /** Blocks: too few weigh-ins for a trustworthy trend. */
  | 'fewWeighIns'
  /** Blocks: no weigh-ins near the start or end of the period. */
  | 'weighInGap'
  | 'missingFood'
  /** Days logged at under half the usual: likely unfinished, left out. */
  | 'incompleteFood'
  /** Intake changed a lot: the water and glycogen that follow look like fat or muscle. */
  | 'intakeShift'
  /** The scale swings more than usual, so the margin is wide. */
  | 'noisyWeight';

const BLOCKING: ReadonlySet<DataIssue> = new Set(['transition', 'fewFoodDays', 'fewWeighIns', 'weighInGap']);

export interface TdeeEstimate {
  /** Estimated daily energy expenditure; null when there's too little data. */
  tdee: number | null;
  /** The days of eating measured (they end `lagDays` before the last weight). */
  startDate: IsoDate;
  endDate: IsoDate;
  windowDays: number;
  /** Complete food days in the window. */
  loggedDays: number;
  /** Days without calories through the last weight: flagged, never counted as 0. */
  missingDates: IsoDate[];
  /** Days logged at under half the usual: flagged and left out. */
  incompleteDates: IsoDate[];
  avgKcal: number | null;
  trendChangeKg: number;
  confidence: TdeeConfidence;
  /** Typical error of `tdee`, kcal/day; null when blocked. */
  marginKcal: number | null;
  issues: DataIssue[];
}

export const DEFAULT_TREND_ALPHA = 0.1;

/**
 * How many days an EMA trend trails the real weight: (1 − α) / α, 9 days at
 * α = 0.1. Food has to be read that much earlier than the trend, or a change
 * in intake is compared with a weight change that hasn't shown up yet: in
 * simulations that alone biased the TDEE by about 130 kcal.
 */
export function trendLagDays(alpha: number): number {
  return Math.min(14, Math.max(0, Math.round((1 - alpha) / alpha)));
}

const MIN_FOOD_COVERAGE = 0.7;
const INCOMPLETE_FOOD_RATIO = 0.5;
const MIN_WEIGH_INS = 8;
const MIN_WEIGH_IN_COVERAGE = 0.5;
/** Weigh-ins needed in the first and in the last week of the period. */
const MIN_WEIGH_INS_AT_ENDS = 2;
const END_DAYS = 7;
/** Intake moved at least this much between the start and the end of the period. */
const INTAKE_SHIFT_KCAL = 250;
/** Water and glycogen that follow a change in intake (a +500 kcal/day step ≈ +1 kg). */
const GLYCOGEN_KG_PER_KCAL = 0.002;
/**
 * Scale noise carries over from day to day (water doesn't vanish overnight),
 * so the textbook EMA error is too small. Simulated over 14, 21 and 28 days
 * the real error was a steady 1.9 times the formula.
 */
const NOISE_CARRY_OVER = 1.9;
const MIN_WEIGHT_SD = 0.3;
const HIGH_CONFIDENCE_MIN_DAYS = 21;
const HIGH_CONFIDENCE_FOOD = 0.9;
const HIGH_CONFIDENCE_WEIGH_INS = 0.7;
const HIGH_CONFIDENCE_MARGIN = 120;
const NOISY_MARGIN = 150;

const mean = (values: readonly number[]) => values.reduce((s, v) => s + v, 0) / values.length;
const sdOf = (values: readonly number[]) => {
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
};

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export interface EstimateOptions {
  /** Days of eating to measure, when the history allows it. */
  windowDays?: number;
  minLoggedDays?: number;
  /** Skip days before this (see settledFrom). */
  notBefore?: IsoDate;
  /** The trend's smoothing (healthSettings.trendAlpha). */
  alpha?: number;
}

/**
 * Adaptive TDEE from your own data over the period ending `endDate`:
 * TDEE ≈ average logged kcal − Δtrend × 7700 / days. The trend filters daily
 * water, glycogen and gut swings but trails by `trendLagDays`, so the food
 * window ends that many days before the last weight. Anything missing or
 * unreliable comes back as `issues`, never as a guess.
 */
export function estimateTdee(
  kcalByDate: ReadonlyMap<IsoDate, number>,
  trend: readonly TrendPoint[],
  endDate: IsoDate,
  { windowDays = 28, minLoggedDays = 14, notBefore, alpha = DEFAULT_TREND_ALPHA }: EstimateOptions = {},
): TdeeEstimate | null {
  const first = trend[0]?.date;
  if (!first || endDate <= first) return null;

  const lagDays = trendLagDays(alpha);
  const foodEnd = addDays(endDate, -lagDays);
  const earliestTrend = addDays(first, 1);
  const earliestStart = notBefore && notBefore > earliestTrend ? notBefore : earliestTrend;
  const wantedStart = addDays(foodEnd, -(windowDays - 1));
  const startDate = wantedStart < earliestStart ? earliestStart : wantedStart;
  const days = Math.max(0, daysBetween(startDate, foodEnd) + 1);

  const seen: { date: IsoDate; kcal: number }[] = [];
  const missingDates: IsoDate[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    const kcal = kcalByDate.get(date);
    if (kcal === undefined) missingDates.push(date);
    else seen.push({ date, kcal });
  }
  const usual = seen.length > 0 ? median(seen.map((s) => s.kcal)) : 0;
  const incompleteDates = seen.filter((s) => s.kcal < usual * INCOMPLETE_FOOD_RATIO).map((s) => s.date);
  const complete = seen.filter((s) => s.kcal >= usual * INCOMPLETE_FOOD_RATIO);
  const eaten = complete.filter((s) => s.date <= foodEnd).map((s) => s.kcal);
  const avgKcal = eaten.length > 0 ? mean(eaten) : null;

  const issues: DataIssue[] = [];
  const shortOfDays = eaten.length < minLoggedDays || eaten.length < days * MIN_FOOD_COVERAGE;
  if (shortOfDays) issues.push(notBefore !== undefined && startDate === notBefore && days < minLoggedDays ? 'transition' : 'fewFoodDays');

  const before = days > 0 ? trendOn(trend, addDays(endDate, -days)) : null;
  const after = trendOn(trend, endDate);
  const trendChangeKg = before !== null && after !== null ? after - before : 0;

  // The weights behind that change: they must be enough, and at both ends.
  const span = days > 0 ? trend.filter((p) => p.date > addDays(endDate, -days) && p.date <= endDate) : [];
  const weighed = span.filter((p) => p.weightKg !== null);
  // Only worth asking once the period is long enough: a too-short one is already blocked, and says why.
  if (days >= minLoggedDays) {
    const atStart = weighed.filter((p) => p.date <= addDays(endDate, -days + END_DAYS)).length;
    const atEnd = weighed.filter((p) => p.date > addDays(endDate, -END_DAYS)).length;
    if (weighed.length < MIN_WEIGH_INS || weighed.length < days * MIN_WEIGH_IN_COVERAGE) issues.push('fewWeighIns');
    else if (atStart < MIN_WEIGH_INS_AT_ENDS || atEnd < MIN_WEIGH_INS_AT_ENDS) issues.push('weighInGap');
  }

  if (missingDates.some((d) => d <= foodEnd)) issues.push('missingFood');
  if (incompleteDates.some((d) => d <= foodEnd)) issues.push('incompleteFood');

  // Compare how much was eaten at the start of the period with the last week the scale has seen.
  const startFood = complete.slice(0, END_DAYS).map((s) => s.kcal);
  const lastFood = complete.filter((s) => s.date > addDays(endDate, -END_DAYS)).map((s) => s.kcal);
  const intakeShift = startFood.length >= 3 && lastFood.length >= 3 ? mean(lastFood) - mean(startFood) : 0;
  const shifted = Math.abs(intakeShift) >= INTAKE_SHIFT_KCAL;
  if (shifted) issues.push('intakeShift');

  const blocked = issues.some((i) => BLOCKING.has(i)) || avgKcal === null || before === null || after === null;
  let marginKcal: number | null = null;
  if (!blocked) {
    const residuals = weighed.map((p) => (p.weightKg ?? 0) - p.trendKg);
    const weightSd = Math.max(MIN_WEIGHT_SD, sdOf(residuals));
    const trendSd = weightSd * Math.sqrt(alpha / (2 - alpha)) * Math.sqrt(2 * (1 - (1 - alpha) ** days)) * NOISE_CARRY_OVER;
    const fromScale = (trendSd * KCAL_PER_KG) / days;
    // Unlogged days are assumed average: an error only as large as the days are many.
    const fromGaps = eaten.length > 1 ? (sdOf(eaten) / Math.sqrt(eaten.length)) * Math.sqrt(1 - eaten.length / days) : 0;
    const fromWater = shifted ? (Math.abs(intakeShift) * GLYCOGEN_KG_PER_KCAL * KCAL_PER_KG) / days : 0;
    marginKcal = Math.sqrt(fromScale ** 2 + fromGaps ** 2 + fromWater ** 2);
    if (marginKcal > NOISY_MARGIN && !shifted) issues.push('noisyWeight');
  }

  const confidence: TdeeConfidence = blocked
    ? 'insufficient'
    : days >= HIGH_CONFIDENCE_MIN_DAYS &&
        eaten.length >= days * HIGH_CONFIDENCE_FOOD &&
        weighed.length >= days * HIGH_CONFIDENCE_WEIGH_INS &&
        !shifted &&
        (marginKcal ?? Infinity) <= HIGH_CONFIDENCE_MARGIN
      ? 'high'
      : 'medium';

  return {
    tdee: blocked || avgKcal === null ? null : avgKcal - (trendChangeKg * KCAL_PER_KG) / days,
    startDate,
    endDate: foodEnd,
    windowDays: days,
    loggedDays: eaten.length,
    missingDates,
    incompleteDates,
    avgKcal,
    trendChangeKg,
    confidence,
    marginKcal,
    issues,
  };
}

const STALE_WINDOW_DAYS = 14;
const STALE_MIN_WEIGH_INS = 4;
const STALE_MIN_FOOD_DAYS = 7;

/**
 * True when the last two weeks hold too little to act on (logging stopped,
 * or weighing did). The weekly target then stays put rather than following
 * formulas that can't see what the person does.
 */
export function dataIsStale(kcalByDate: ReadonlyMap<IsoDate, number>, trend: readonly TrendPoint[], endDate: IsoDate): boolean {
  const from = addDays(endDate, -(STALE_WINDOW_DAYS - 1));
  let food = 0;
  for (let date = from; date <= endDate; date = addDays(date, 1)) if (kcalByDate.has(date)) food++;
  const weighIns = trend.filter((p) => p.date >= from && p.date <= endDate && p.weightKg !== null).length;
  return weighIns < STALE_MIN_WEIGH_INS || food < STALE_MIN_FOOD_DAYS;
}
