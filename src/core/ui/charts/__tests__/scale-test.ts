import { linearScale, niceDomain, niceStep, spreadTicks } from '../scale';

describe('chart scale', () => {
  test('niceStep picks 1, 2, 2.5 or 5 × 10^n', () => {
    expect(niceStep(2, 5)).toBe(0.5);
    expect(niceStep(1, 5)).toBe(0.25);
    expect(niceStep(30, 4)).toBe(10);
  });

  test('niceDomain widens to round ticks around the data', () => {
    expect(niceDomain(74.3, 76.4)).toEqual({ min: 74, max: 77, ticks: [74, 75, 76, 77] });
  });

  test('niceDomain gives a flat series a minimum span', () => {
    const domain = niceDomain(75, 75);
    expect(domain.min).toBeLessThanOrEqual(74.5);
    expect(domain.max).toBeGreaterThanOrEqual(75.5);
  });

  test('spreadTicks spreads integer positions including both ends', () => {
    expect(spreadTicks(0, 20)).toEqual([0, 7, 13, 20]);
    expect(spreadTicks(0, 2)).toEqual([0, 1, 2]);
    expect(spreadTicks(5, 5)).toEqual([5]);
  });

  test('linearScale maps domain to range, inverted for y', () => {
    const y = linearScale([74, 77], [200, 10]);
    expect(y(74)).toBe(200);
    expect(y(77)).toBe(10);
    expect(linearScale([3, 3], [0, 100])(3)).toBe(50);
  });
});
