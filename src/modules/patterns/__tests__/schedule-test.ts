import { searchDue } from '../schedule';

// Weeks that start on Saturday (6). 2026-10-24 is a Saturday.
describe('when the pattern search runs on its own', () => {
  const at = (iso: string) => new Date(iso);

  test('first time ever', () => {
    expect(searchDue(null, at('2026-10-25T09:00:00'), 6, null)).toBe('week');
  });

  test('once per week: not again in the same week, again once a new week starts', () => {
    expect(searchDue('2026-10-24T08:00:00.000Z', at('2026-10-29T09:00:00'), 6, null)).toBeNull();
    expect(searchDue('2026-10-29T08:00:00.000Z', at('2026-10-31T09:00:00'), 6, null)).toBe('week');
  });

  test('after a big import that came after the last search', () => {
    expect(searchDue('2026-10-25T08:00:00.000Z', at('2026-10-27T09:00:00'), 6, '2026-10-27T07:00:00.000Z')).toBe('import');
    expect(searchDue('2026-10-27T08:00:00.000Z', at('2026-10-27T09:00:00'), 6, '2026-10-27T07:00:00.000Z')).toBeNull();
  });
});
