import { travelTargets } from '../travel';

test('protein at 1.8 g/kg to the nearest 10 g; steps at the usual of the weeks before, never under 7,000', () => {
  expect(travelTargets(76, [9100, 10400, 8800, 12000])).toEqual({ proteinG: 140, steps: 10000 });
  expect(travelTargets(80, [4000, 5200])).toEqual({ proteinG: 140, steps: 7000 });
  expect(travelTargets(70, [])).toEqual({ proteinG: 130, steps: 7000 });
});
