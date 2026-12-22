import {
  benjaminiHochberg,
  cliffsDelta,
  groupsPermutationP,
  mean,
  median,
  mulberry32,
  pairLagged,
  pearson,
  rank,
  spearman,
  spearmanApproxP,
  spearmanPermutationP,
  tertileGroups,
  tTwoSidedP,
  twoGroupPermutationP,
} from '../stats';

/** Standard normal from two uniforms (Box–Muller). */
function normal(random: () => number): number {
  const u = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}
const noise = (random: () => number, n: number) => Array.from({ length: n }, () => normal(random));

const shiftDate = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const dayList = (n: number) => Array.from({ length: n }, (_, i) => shiftDate('2026-01-01', i));

describe('basics', () => {
  test('rank averages ties', () => {
    expect(rank([10, 20, 20, 5])).toEqual([2, 3.5, 3.5, 1]);
  });

  test('spearman sees any monotonic shape; pearson is NaN for a constant', () => {
    const x = [1, 2, 3, 4, 5, 6];
    expect(spearman(x, x.map((v) => v ** 3))).toBeCloseTo(1);
    expect(spearman(x, x.map((v) => -Math.exp(v)))).toBeCloseTo(-1);
    expect(pearson(x, [1, 1, 1, 1, 1, 1])).toBeNaN();
  });

  test('mean and median', () => {
    expect(mean([1, 2, 3, 10])).toBe(4);
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });

  test("Student's t p-values match tables", () => {
    expect(tTwoSidedP(0, 10)).toBeCloseTo(1, 6);
    expect(tTwoSidedP(2.228, 10)).toBeCloseTo(0.05, 3);
    expect(tTwoSidedP(2.0, 30)).toBeCloseTo(0.0546, 3);
  });

  test("Cliff's delta matches brute force", () => {
    expect(cliffsDelta([1, 2, 3], [4, 5])).toBe(-1);
    expect(cliffsDelta([4, 5], [1, 2, 3])).toBe(1);
    expect(cliffsDelta([1, 2, 3], [1, 2, 3])).toBe(0);
    const r = mulberry32(7);
    const a = noise(r, 40).map((v) => Math.round(v * 2));
    const b = noise(r, 30).map((v) => Math.round(v * 2) + 1);
    let brute = 0;
    for (const x of a) for (const y of b) brute += Math.sign(x - y);
    expect(cliffsDelta(a, b)).toBeCloseTo(brute / (a.length * b.length), 10);
  });

  test('Benjamini–Hochberg q-values', () => {
    expect(benjaminiHochberg([0.01, 0.04, 0.03, 0.005])).toEqual([0.02, 0.04, 0.04, 0.02]);
    expect(benjaminiHochberg([0.9, 0.5])).toEqual([0.9, 0.9]);
  });

  test('the PRNG is deterministic', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  test('tertile groups split low and high thirds', () => {
    const { low, high } = tertileGroups([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(low).toEqual([0, 1, 2]);
    expect(high).toEqual([6, 7, 8]);
  });
});

describe('finds planted effects', () => {
  const opts = () => ({ random: mulberry32(1), maxPermutations: 1000 });

  test('correlation: y = 0.45·x + noise over 80 days', () => {
    const r = mulberry32(11);
    const x = noise(r, 80);
    const y = x.map((v) => 0.45 * v + normal(r));
    const { rho, p } = spearmanPermutationP(x, y, opts());
    expect(rho).toBeGreaterThan(0.25);
    expect(p).toBeLessThan(0.01);
    // The cheap screening p agrees with the permutation p in order of magnitude.
    expect(spearmanApproxP(rho, 80)).toBeLessThan(0.01);
  });

  test('weekday: one day of the week is 1 SD higher over 20 weeks', () => {
    const r = mulberry32(12);
    const groups = Array.from({ length: 7 }, (_, day) => noise(r, 20).map((v) => v + (day === 1 ? 1 : 0)));
    expect(groupsPermutationP(groups, opts()).p).toBeLessThan(0.01);
  });

  test('threshold: nights under 6 h vs over 7 h, next-day performance 0.8 SD apart', () => {
    const r = mulberry32(13);
    const short = noise(r, 25).map((v) => v - 0.4);
    const long = noise(r, 35).map((v) => v + 0.4);
    const { diff, p } = twoGroupPermutationP(short, long, opts());
    expect(diff).toBeLessThan(0);
    expect(p).toBeLessThan(0.01);
    expect(cliffsDelta(short, long)).toBeLessThan(-0.3);
  });

  test('lag 1: today’s y follows yesterday’s x, and lag 0 shows nothing', () => {
    const r = mulberry32(14);
    const days = dayList(90);
    const xs = noise(r, 90);
    const a = new Map(days.map((d, i) => [d, xs[i] ?? 0]));
    const b = new Map(days.map((d, i) => [d, 0.6 * (xs[i - 1] ?? 0) + normal(r)]));

    const lag1 = pairLagged(a, b, 1, shiftDate);
    expect(lag1.x).toHaveLength(89);
    const one = spearmanPermutationP(lag1.x, lag1.y, opts());
    expect(one.p).toBeLessThan(0.01);

    const lag0 = pairLagged(a, b, 0, shiftDate);
    expect(spearmanPermutationP(lag0.x, lag0.y, opts()).p).toBeGreaterThan(0.05);
  });
});

describe('stays quiet on pure noise', () => {
  test('50 random datasets × 40 tests each: almost no findings after FDR', () => {
    let datasetsWithFindings = 0;
    let findings = 0;
    for (let dataset = 0; dataset < 50; dataset++) {
      const r = mulberry32(1000 + dataset);
      const opts = { random: mulberry32(dataset), maxPermutations: 1000 };
      const ps: number[] = [];
      for (let t = 0; t < 40; t++) {
        const n = 30 + Math.floor(r() * 90);
        if (t % 3 === 0) {
          ps.push(spearmanPermutationP(noise(r, n), noise(r, n), opts).p);
        } else if (t % 3 === 1) {
          ps.push(twoGroupPermutationP(noise(r, Math.floor(n / 2)), noise(r, Math.ceil(n / 2)), opts).p);
        } else {
          ps.push(groupsPermutationP(Array.from({ length: 7 }, () => noise(r, Math.max(8, Math.floor(n / 7)))), opts).p);
        }
      }
      const found = benjaminiHochberg(ps).filter((q) => q <= 0.1).length;
      findings += found;
      if (found > 0) datasetsWithFindings++;
    }
    // BH keeps P(any false finding) ≤ 0.1 under pure noise: about ≤ 5 of 50 datasets.
    expect(datasetsWithFindings).toBeLessThanOrEqual(8);
    expect(findings / 50).toBeLessThanOrEqual(0.2);
  });
});
