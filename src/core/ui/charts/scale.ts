/** A "round" step (1, 2, 2.5 or 5 × 10^n) that splits `span` into about `targetTicks` ticks. */
export function niceStep(span: number, targetTicks: number): number {
  const raw = span / Math.max(1, targetTicks - 1);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

/**
 * Widens [min, max] to round tick values. `minSpan` keeps a flat series
 * (e.g. 75.0 every day) from being blown up into meaningless noise.
 */
export function niceDomain(
  min: number,
  max: number,
  targetTicks = 4,
  minSpan = 1,
): { min: number; max: number; ticks: number[] } {
  let lo = min;
  let hi = max;
  if (hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const step = niceStep(hi - lo, targetTicks);
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let i = 0; start + i * step <= end + step / 2; i++) {
    ticks.push(Number((start + i * step).toFixed(10)));
  }
  return { min: start, max: end, ticks };
}

/** Up to `count` evenly spaced integer positions from `min` to `max`, both included. */
export function spreadTicks(min: number, max: number, count = 4): number[] {
  const span = max - min;
  if (span <= 0) return [min];
  const n = Math.min(count, span + 1);
  const ticks = Array.from({ length: n }, (_, i) => Math.round(min + (i * span) / (n - 1)));
  return [...new Set(ticks)];
}

export function linearScale(domain: [number, number], range: [number, number]): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const ratio = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (value) => (d1 === d0 ? (r0 + r1) / 2 : r0 + (value - d0) * ratio);
}
