import { nextWeekly, planReminders, type ReminderDef } from '../schedule';

const def = (id: string, schedule: ReminderDef['schedule'], hour = 8, minute = 0): ReminderDef => ({
  id,
  label: id,
  title: id,
  body: id,
  schedule,
  hour,
  minute,
  route: '/today',
});

describe('planReminders', () => {
  const now = new Date(2026, 9, 24, 10, 0); // Saturday 24 Oct 2026, 10:00

  test('daily and weekly use the defaults; weekly follows the week-start day', () => {
    const plan = planReminders([def('a', { kind: 'daily' }), def('b', { kind: 'weekly' }, 20, 0)], {}, 6, now);
    expect(plan.map((p) => p.trigger)).toEqual([
      { kind: 'daily', hour: 8, minute: 0 },
      { kind: 'weekly', weekday: 6, hour: 20, minute: 0 },
    ]);
  });

  test('a weekly reminder can name its own day', () => {
    const plan = planReminders([def('a', { kind: 'weekly', weekday: 0 }, 20, 0)], {}, 6, now);
    expect(plan[0]?.trigger).toEqual({ kind: 'weekly', weekday: 0, hour: 20, minute: 0 });
  });

  test('next firing of a weekly reminder', () => {
    expect(nextWeekly(0, 20, 0, now)).toEqual(new Date(2026, 9, 25, 20, 0)); // Saturday → tomorrow
    expect(nextWeekly(6, 20, 0, now)).toEqual(new Date(2026, 9, 24, 20, 0)); // later today
    expect(nextWeekly(6, 9, 0, now)).toEqual(new Date(2026, 9, 31, 9, 0)); // already passed today
  });

  test('real numbers are sent only while they are true; afterwards the plain text', () => {
    const review: ReminderDef = {
      ...def('r', { kind: 'weekly', weekday: 0 }, 20, 0),
      body: 'plain',
      fresh: { body: 'numbers', until: '2026-10-25' },
    };
    const bodyAt = (at: Date) => planReminders([review], {}, 6, at)[0]?.body;
    expect(bodyAt(now)).toBe('numbers'); // Saturday: fires tomorrow
    expect(bodyAt(new Date(2026, 9, 25, 19, 0))).toBe('numbers'); // Sunday before it fires
    expect(bodyAt(new Date(2026, 9, 25, 21, 0))).toBe('plain'); // Sunday after it fired: next is a week away
  });

  test('user overrides change the time or switch a reminder off', () => {
    const plan = planReminders(
      [def('a', { kind: 'daily' }), def('b', { kind: 'weekly' })],
      { a: { enabled: true, hour: 7, minute: 15 }, b: { enabled: false, hour: 8, minute: 0 } },
      6,
      now,
    );
    expect(plan).toHaveLength(1);
    expect(plan[0]?.trigger).toEqual({ kind: 'daily', hour: 7, minute: 15 });
  });

  test('a one-off reminder fires on its day; if overdue, later today or tomorrow', () => {
    const at = (date: string, hour: number) =>
      (planReminders([def('m', { kind: 'once', date }, hour)], {}, 6, now)[0]?.trigger as { date: Date }).date;

    expect(at('2026-10-31', 9)).toEqual(new Date(2026, 9, 31, 9, 0));
    expect(at('2026-10-20', 18)).toEqual(new Date(2026, 9, 24, 18, 0)); // overdue, still today
    expect(at('2026-10-20', 9)).toEqual(new Date(2026, 9, 25, 9, 0)); // overdue, 9:00 already passed
  });
});
