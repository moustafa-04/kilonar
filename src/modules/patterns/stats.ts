/**
 * Pure statistics for the pattern detector: ranks, Spearman, effect sizes,
 * permutation tests and false-discovery control. No normality assumptions;
 * every p-value that decides a finding comes from shuffling the data itself.
 */

/** A small, fast, seedable PRNG (mulberry32): the same data always gives the same findings. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** State of the inline xorshift32 generator used in the hot shuffling loops (never 0). */
export interface FastRng {
  s: number;
}

export function fastRng(random: () => number): FastRng {
  return { s: Math.floor(random() * 0xffffffff) | 1 };
}

/**
 * Fisher–Yates with xorshift32 inlined: a closure call per element was the
 * bulk of a run's time (and far slower again on the phone's interpreter).
 */
export function fastShuffle(values: number[] | Float64Array, rng: FastRng): void {
  let s = rng.s;
  for (let i = values.length - 1; i > 0; i--) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const j = (s >>> 0) % (i + 1);
    const tmp = values[i] as number;
    values[i] = values[j] as number;
    values[j] = tmp;
  }
  rng.s = s;
}

/** Fisher–Yates, in place. */
export function shuffle<T>(values: T[], random: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = values[i] as T;
    values[i] = values[j] as T;
    values[j] = tmp;
  }
  return values;
}

export function mean(values: readonly number[]): number {
  let sum = 0;
  for (const v of values) sum += v;
  return values.length > 0 ? sum / values.length : NaN;
}

/** Linear-interpolated quantile, q in [0, 1]. */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? NaN;
  const b = sorted[hi] ?? NaN;
  return a + (b - a) * (pos - lo);
}

export const median = (values: readonly number[]) => quantile(values, 0.5);

/** Ranks from 1, ties get their average rank. */
export function rank(values: readonly number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]?.[0] === order[i]?.[0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[order[k]?.[1] ?? 0] = avg;
    i = j + 1;
  }
  return ranks;
}

/** Pearson correlation; NaN when either side is constant. */
export function pearson(x: readonly number[], y: readonly number[]): number {
  const n = x.length;
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = (x[i] ?? 0) - mx;
    const dy = (y[i] ?? 0) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx === 0 || syy === 0 ? NaN : sxy / Math.sqrt(sxx * syy);
}

/** Spearman's ρ: Pearson on ranks, robust to outliers and any monotonic shape. */
export const spearman = (x: readonly number[], y: readonly number[]) => pearson(rank(x), rank(y));

// --- Student's t distribution, for the cheap screening p-value ---

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const ci of c) ser += ci / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Continued fraction for the incomplete beta function (Numerical Recipes betacf). */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(a, b, x)) / a
    : 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Two-sided p-value of Student's t with `df` degrees of freedom. */
export function tTwoSidedP(t: number, df: number): number {
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

/** Cheap two-sided p for Spearman's ρ (t approximation): only for screening. */
export function spearmanApproxP(rho: number, n: number): number {
  if (!Number.isFinite(rho) || n < 4) return 1;
  if (Math.abs(rho) >= 1) return 0;
  return tTwoSidedP(rho * Math.sqrt((n - 2) / (1 - rho * rho)), n - 2);
}

/** Regularized upper incomplete gamma Q(a, x), for the χ² screening p. */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const gln = logGamma(a);
  if (x < a + 1) {
    let sum = 1 / a;
    let del = sum;
    let ap = a;
    for (let n = 0; n < 200; n++) {
      ap++;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 3e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  const FPMIN = 1e-300;
  let b = x + 1 - a;
  let c = 1 / FPMIN;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

/** Upper-tail p of χ² with `df` degrees of freedom. */
export const chiSquareP = (x: number, df: number) => gammaQ(df / 2, x / 2);

/** Cheap two-sided p for a difference of means (Welch's t): only for screening. */
export function welchApproxP(a: readonly number[], b: readonly number[]): number {
  const na = a.length;
  const nb = b.length;
  if (na < 2 || nb < 2) return 1;
  const ma = mean(a);
  const mb = mean(b);
  let va = 0;
  let vb = 0;
  for (const v of a) va += (v - ma) ** 2;
  for (const v of b) vb += (v - mb) ** 2;
  va /= na - 1;
  vb /= nb - 1;
  const se2 = va / na + vb / nb;
  if (se2 === 0) return ma === mb ? 1 : 0;
  const df = se2 ** 2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1));
  return tTwoSidedP((ma - mb) / Math.sqrt(se2), df);
}

// --- Effect sizes ---

/**
 * Cliff's delta: P(a > b) − P(a < b), from −1 to 1. Unit-free, so a sleep
 * effect and a strength effect are comparable. |δ| ≥ 0.3 is a medium effect.
 */
export function cliffsDelta(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const sorted = [...b].sort((x, y) => x - y);
  // For each a: count of b below and above, by binary search. O((n + m) log m).
  const lowerBound = (v: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((sorted[mid] ?? 0) < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const upperBound = (v: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((sorted[mid] ?? 0) <= v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  let score = 0;
  for (const v of a) score += lowerBound(v) - (sorted.length - upperBound(v));
  return score / (a.length * b.length);
}

// --- Permutation tests ---

export interface PermutationOptions {
  random: () => number;
  /** Shuffles for an ordinary test. */
  maxPermutations?: number;
  /**
   * Shuffles for a test that looks strong after the first round (≤ 2 as
   * extreme): 1000 shuffles can't show a p below 0.001, too coarse once a
   * run corrects for a few hundred tests. Only the few strong ones pay.
   */
  extendTo?: number;
  /**
   * Besag–Clifford early stop: after this many shuffles at least as extreme
   * as the data, the effect clearly isn't significant; stop there.
   */
  stopAfterHits?: number;
}

export interface PermutationResult {
  p: number;
  /** Shuffles at least as extreme as the data. */
  hits: number;
  runs: number;
  /** The shuffled statistics, when asked for (for a tail fit). */
  stats?: number[];
}

/**
 * Generic two-sided Monte-Carlo test: `shuffled()` returns the statistic
 * for one random relabelling; extreme = |stat| ≥ |observed|.
 */
export function permutationTest(
  observed: number,
  shuffled: () => number,
  options: PermutationOptions,
  keepStats = false,
): PermutationResult {
  const base = options.maxPermutations ?? 1000;
  const extended = Math.max(base, options.extendTo ?? 20_000);
  const stop = options.stopAfterHits ?? 20;
  const target = Math.abs(observed) - 1e-12;
  const stats: number[] | undefined = keepStats ? [] : undefined;
  let hits = 0;
  let runs = 0;
  let max = base;
  while (runs < max) {
    runs++;
    const value = shuffled();
    if (runs <= base) stats?.push(value);
    if (Math.abs(value) >= target) {
      hits++;
      if (hits >= stop) return { p: hits / runs, hits, runs, stats };
    }
    if (runs === base && hits <= 2) max = extended;
  }
  return { p: (hits + 1) / (runs + 1), hits, runs, stats };
}

export const permutationP = (observed: number, shuffled: () => number, options: PermutationOptions) =>
  permutationTest(observed, shuffled, options).p;

/**
 * When not one of the (extended) shuffles reached the data, they have shown
 * p < 1/20 000; the matching analytic test then gives the finer tail.
 */
export function refineTail(result: PermutationResult, analyticP: () => number): number {
  return result.hits === 0 ? Math.min(result.p, analyticP()) : result.p;
}

/**
 * Tail p of a maximum statistic beyond all shuffles, from a Gumbel
 * distribution fitted to the shuffled values by moments (the extreme-value
 * shape of a maximum over many splits).
 */
export function gumbelTailP(observed: number, shuffledStats: readonly number[]): number {
  const m = mean(shuffledStats);
  let ss = 0;
  for (const v of shuffledStats) ss += (v - m) ** 2;
  const sd = Math.sqrt(ss / Math.max(1, shuffledStats.length - 1));
  if (sd === 0) return observed > m ? 0 : 1;
  const beta = (sd * Math.sqrt(6)) / Math.PI;
  const mu = m - 0.5772156649 * beta;
  return -Math.expm1(-Math.exp(-(observed - mu) / beta));
}

/** Permutation p for Spearman's ρ: shuffle one side's ranks (ρ is then a dot product of centred ranks). */
export function spearmanPermutationP(x: readonly number[], y: readonly number[], options: PermutationOptions) {
  const rx = rank(x);
  const ry = rank(y);
  const observed = pearson(rx, ry);
  if (!Number.isFinite(observed)) return { rho: 0, p: 1 };
  const n = rx.length;
  const mx = mean(rx);
  const my = mean(ry);
  const cx = Float64Array.from(rx, (v) => v - mx);
  const cy = Float64Array.from(ry, (v) => v - my);
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (cx[i] as number) ** 2;
    syy += (cy[i] as number) ** 2;
  }
  const scale = Math.sqrt(sxx * syy);
  const rng = fastRng(options.random);
  const result = permutationTest(
    observed,
    () => {
      fastShuffle(cy, rng);
      let dot = 0;
      for (let i = 0; i < n; i++) dot += (cx[i] as number) * (cy[i] as number);
      return dot / scale;
    },
    options,
  );
  return { rho: observed, p: refineTail(result, () => spearmanApproxP(observed, n)) };
}

/**
 * Permutation p for a difference of means between two groups. Each shuffle
 * only draws the smaller group (partial Fisher–Yates), which is all the
 * statistic needs.
 */
export function twoGroupPermutationP(a: readonly number[], b: readonly number[], options: PermutationOptions) {
  const all = Float64Array.from([...a, ...b]);
  let total = 0;
  for (const v of all) total += v;
  const small = Math.min(a.length, b.length);
  const n = all.length;
  const observed = mean(a) - mean(b);
  const sign = a.length <= b.length ? 1 : -1;
  const rng = fastRng(options.random);
  const shuffled = () => {
    let s = rng.s;
    let sum = 0;
    for (let i = 0; i < small; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const j = i + ((s >>> 0) % (n - i));
      const tmp = all[i] as number;
      all[i] = all[j] as number;
      all[j] = tmp;
      sum += all[i] as number;
    }
    rng.s = s;
    // Mean of the drawn group minus the rest, signed as (a − b).
    return sign * (sum / small - (total - sum) / (n - small));
  };
  return { diff: observed, p: refineTail(permutationTest(observed, shuffled, options), () => welchApproxP(a, b)) };
}

/**
 * Kruskal–Wallis H on ranks: do several groups (e.g. weekdays) differ?
 * Tested by shuffling the labels, so no chi-square approximation.
 */
export function groupsPermutationP(groups: readonly (readonly number[])[], options: PermutationOptions) {
  const values = groups.flat();
  const ranks = rank(values);
  const sizes = groups.map((g) => g.length);
  const observed = kruskalWallisH(ranks, sizes);
  const work = [...ranks];
  const rng = fastRng(options.random);
  // H is never negative; its larger values are the extreme ones.
  const result = permutationTest(
    observed,
    () => {
      fastShuffle(work, rng);
      return kruskalWallisH(work, sizes);
    },
    options,
  );
  return { h: observed, p: refineTail(result, () => chiSquareP(observed, groups.length - 1)) };
}

/** Kruskal–Wallis H from pooled ranks laid out group after group. */
export function kruskalWallisH(ranks: ArrayLike<number>, sizes: readonly number[]): number {
  const n = ranks.length;
  let sum = 0;
  let offset = 0;
  for (const size of sizes) {
    let s = 0;
    for (let i = offset; i < offset + size; i++) s += ranks[i] ?? 0;
    sum += (s * s) / size;
    offset += size;
  }
  return (12 / (n * (n + 1))) * sum - 3 * (n + 1);
}

/** Cheap p for "do the groups differ" (χ² approximation of H): only for screening. */
export function kruskalWallisApproxP(groups: readonly (readonly number[])[]): number {
  return chiSquareP(
    kruskalWallisH(
      rank(groups.flat()),
      groups.map((g) => g.length),
    ),
    groups.length - 1,
  );
}

// --- Multiple testing ---

/**
 * Benjamini–Hochberg q-values: the false-discovery rate at which each test
 * would be called significant. Keep the tests with q ≤ 0.1.
 */
export function benjaminiHochberg(pValues: readonly number[]): number[] {
  const m = pValues.length;
  const order = pValues.map((p, i) => [p, i] as const).sort((a, b) => a[0] - b[0]);
  const q = new Array<number>(m);
  let running = 1;
  for (let k = m - 1; k >= 0; k--) {
    const [p, i] = order[k] ?? [1, 0];
    running = Math.min(running, (p * m) / (k + 1));
    q[i] = Math.min(1, running);
  }
  return q;
}

// --- Helpers for detectors ---

/** Pairs metric A on day t with metric B on day t + lag; days where either is missing are skipped. */
export function pairLagged(
  a: ReadonlyMap<string, number>,
  b: ReadonlyMap<string, number>,
  lag: number,
  shiftDate: (date: string, days: number) => string,
): { dates: string[]; x: number[]; y: number[] } {
  const dates: string[] = [];
  const x: number[] = [];
  const y: number[] = [];
  for (const [date, va] of a) {
    const vb = b.get(lag === 0 ? date : shiftDate(date, lag));
    if (vb === undefined) continue;
    dates.push(date);
    x.push(va);
    y.push(vb);
  }
  return { dates, x, y };
}

/** Split indexes into the bottom and top third of `values` (ties stay together on the cut). */
export function tertileGroups(values: readonly number[]): { low: number[]; high: number[]; lowCut: number; highCut: number } {
  const lowCut = quantile(values, 1 / 3);
  const highCut = quantile(values, 2 / 3);
  const low: number[] = [];
  const high: number[] = [];
  values.forEach((v, i) => {
    if (v <= lowCut) low.push(i);
    else if (v >= highCut) high.push(i);
  });
  return { low, high, lowCut, highCut };
}
