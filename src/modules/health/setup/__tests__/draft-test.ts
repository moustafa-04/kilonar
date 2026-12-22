import {
  EMPTY_DRAFT,
  keepGoal,
  kgPerWeek,
  PACES,
  paceBand,
  programOf,
  readBody,
  readDay,
  readGoal,
  type SetupBody,
  type SetupDraft,
  suggestedGoalWeight,
} from '../draft';

const YEAR = 2027;
const ANSWERED: SetupDraft = { ...EMPTY_DRAFT, sex: 'male', birthYear: '1990', heightCm: '178', weightKg: '92' };
const BODY: SetupBody = { sex: 'male', birthYear: 1990, heightCm: 178, weightKg: 92 };
const body = (patch: Partial<SetupBody>): SetupBody => ({ ...BODY, ...patch });

describe('about you', () => {
  test('reads the body, on any keyboard', () => {
    expect(readBody(ANSWERED, YEAR)).toEqual(BODY);
    expect(readBody({ ...ANSWERED, birthYear: '١٩٩٠', heightCm: '١٧٨', weightKg: '٩٢٫٤' }, YEAR)).toEqual(body({ weightKg: 92.4 }));
  });

  test('a height in meters is one too', () => {
    expect(readBody({ ...ANSWERED, heightCm: '1.78' }, YEAR)).toMatchObject({ heightCm: 178 });
  });

  test('names the first thing missing or wrong', () => {
    expect(readBody(EMPTY_DRAFT, YEAR)).toBe('sex');
    expect(readBody({ ...ANSWERED, birthYear: '' }, YEAR)).toBe('birthYear');
    expect(readBody({ ...ANSWERED, birthYear: '90' }, YEAR)).toBe('birthYear');
    expect(readBody({ ...ANSWERED, birthYear: '2030' }, YEAR)).toBe('birthYear');
    expect(readBody({ ...ANSWERED, birthYear: '2018' }, YEAR)).toBe('tooYoung');
    expect(readBody({ ...ANSWERED, heightCm: '17' }, YEAR)).toBe('height');
    expect(readBody({ ...ANSWERED, weightKg: '9' }, YEAR)).toBe('weight');
  });
});

describe('the goal', () => {
  test('suggests a first goal that can be reached and is healthy', () => {
    expect(suggestedGoalWeight('cut', BODY)).toBe('83');
    // Within the healthy range: half as much, and never under it.
    expect(suggestedGoalWeight('cut', body({ weightKg: 72 }))).toBe('68');
    expect(suggestedGoalWeight('cut', body({ weightKg: 60.5 }))).toBe('59');
    expect(suggestedGoalWeight('bulk', body({ weightKg: 65 }))).toBe('68');
    expect(suggestedGoalWeight('maintain', BODY)).toBe('');
  });

  test('whatever is suggested is accepted', () => {
    for (const weightKg of [60.2, 61, 64.4, 79, 79.5, 92, 140.3]) {
      for (const goal of ['cut', 'bulk'] as const) {
        const b = body({ weightKg });
        expect(typeof readGoal({ ...ANSWERED, goal, goalWeightKg: suggestedGoalWeight(goal, b) }, b, YEAR)).toBe('object');
      }
    }
  });

  test('names what is wrong with it', () => {
    const goal = (patch: Partial<SetupDraft>) => readGoal({ ...ANSWERED, ...patch }, BODY, YEAR);
    expect(goal({})).toBe('goal');
    expect(goal({ goal: 'cut' })).toBe('goalWeight');
    expect(goal({ goal: 'cut', goalWeightKg: '92' })).toBe('notLower');
    expect(goal({ goal: 'cut', goalWeightKg: '58' })).toBe('tooLow');
    expect(goal({ goal: 'bulk', goalWeightKg: '90' })).toBe('notHigher');
    expect(goal({ goal: 'maintain' })).toMatchObject({ type: 'maintain', weightKg: null, weeks: null });
  });

  test('the pace is a share of the body, and gets there in time', () => {
    const goal = readGoal({ ...ANSWERED, goal: 'cut', goalWeightKg: '82' }, BODY, YEAR);
    if (typeof goal !== 'object') throw new Error(goal);
    expect(goal).toMatchObject({ rateMinPct: -0.75, rateMaxPct: -0.5 });
    expect(kgPerWeek(92, goal)).toBeCloseTo(-0.575);
    expect(goal.weeks).toBeCloseTo(18.4, 1);
    // The faster, the sooner, and never over 1% a week.
    const weeks = PACES.map((pace) => {
      const g = readGoal({ ...ANSWERED, pace, goal: 'cut', goalWeightKg: '82' }, BODY, YEAR);
      return typeof g === 'object' ? (g.weeks ?? 0) : 0;
    });
    expect([...weeks].sort((a, b) => b - a)).toEqual(weeks);
    for (const type of ['cut', 'bulk', 'maintain'] as const) {
      for (const pace of PACES) {
        const band = paceBand(type, pace);
        expect(Math.max(Math.abs(band.rateMinPct), Math.abs(band.rateMaxPct))).toBeLessThanOrEqual(1);
        expect(band.rateMinPct).toBeLessThanOrEqual(band.rateMaxPct);
      }
    }
  });

  test('a changed body asks again only for what no longer fits', () => {
    const draft: SetupDraft = { ...ANSWERED, goal: 'cut', goalWeightKg: '82' };
    expect(keepGoal(draft, BODY, YEAR)).toBe(draft);
    expect(keepGoal(draft, body({ weightKg: 80 }), YEAR)).toMatchObject({ goal: 'cut', goalWeightKg: '72' });
    expect(keepGoal(draft, body({ weightKg: 58 }), YEAR)).toMatchObject({ goal: null, goalWeightKg: '' });
  });
});

describe('the day and the program', () => {
  test('both answers are needed; no training is one', () => {
    expect(readDay(ANSWERED)).toBe('activity');
    expect(readDay({ ...ANSWERED, activity: 'sitting' })).toBe('trainingDays');
    expect(readDay({ ...ANSWERED, activity: 'sitting', trainingDays: 0 })).toEqual({ activityLevel: 'sitting', trainingDays: 0 });
  });

  test('becomes a program from today that runs until the goal weight, however far', () => {
    const goal = readGoal({ ...ANSWERED, goal: 'cut', goalWeightKg: '82' }, BODY, YEAR);
    if (typeof goal !== 'object') throw new Error(goal);
    expect(programOf(goal, BODY, 'Fat loss', '2027-01-05')).toEqual({
      name: 'Fat loss',
      type: 'cut',
      startDate: '2027-01-05',
      startWeightKg: 92,
      rateMinPct: -0.75,
      rateMaxPct: -0.5,
      plannedWeeks: null,
      goalWeightKg: 82,
      goalBfPct: null,
      notes: null,
    });
    const hold = readGoal({ ...ANSWERED, goal: 'maintain' }, BODY, YEAR);
    if (typeof hold !== 'object') throw new Error(hold);
    expect(programOf(hold, BODY, 'x', '2027-01-05')).toMatchObject({ plannedWeeks: null, goalWeightKg: null });
  });
});
