import { searchByText } from '@/core/i18n/search';
import type { Suggestion } from '../logic/progression';
import {
  type DraftExercise,
  type DraftSet,
  endOf,
  minuteAfter,
  moveToDay,
  newExercise,
  nextSet,
  progressOf,
  readSet,
  setsFromLastTime,
  setsFromStored,
  setsToStore,
  type StoredSet,
  type WorkoutDraft,
} from '../logic/workout-draft';

const line = (weight: string, reps: string, over: Partial<DraftSet> = {}): DraftSet => ({ weight, reps, done: true, warmup: false, ...over });
const stored = (weightKg: number | null, reps: number | null, over: Partial<StoredSet> = {}): StoredSet => ({
  setType: 'normal',
  weightKg,
  reps,
  durationS: null,
  ...over,
});
const draft = (exercises: DraftExercise[], over: Partial<WorkoutDraft> = {}): WorkoutDraft => ({
  startTime: '2026-12-14T18:00',
  endTime: null,
  title: 'Upper',
  note: '',
  exercises,
  editing: null,
  lastSetAt: null,
  ...over,
});
const weighted = () => 'weight' as const;

describe('reading a set', () => {
  test('weight and repetitions, with Arabic digits and separators too', () => {
    expect(readSet(line('82.5', '8'), 'weight')).toEqual({ weightKg: 82.5, reps: 8, durationS: null });
    expect(readSet(line('82,5', '8'), 'weight')).toEqual({ weightKg: 82.5, reps: 8, durationS: null });
    expect(readSet(line('٨٢٫٥', '٨'), 'weight')).toEqual({ weightKg: 82.5, reps: 8, durationS: null });
    expect(readSet(line('0', '12'), 'weight')).toEqual({ weightKg: 0, reps: 12, durationS: null });
  });

  test('a missing or impossible number is no set', () => {
    for (const bad of [line('', '8'), line('80', ''), line('80', '0'), line('80', '8.5'), line('8000', '8'), line('80', '800'), line('x', '8')]) {
      expect([bad.weight, bad.reps, readSet(bad, 'weight')]).toEqual([bad.weight, bad.reps, null]);
    }
  });

  test('bodyweight and holds need no weight; a hold counts seconds; the help of a machine has to be written', () => {
    expect(readSet(line('', '12'), 'reps')).toEqual({ weightKg: null, reps: 12, durationS: null });
    expect(readSet(line('0', '12'), 'reps')).toEqual({ weightKg: null, reps: 12, durationS: null });
    expect(readSet(line('10', '6'), 'reps')).toEqual({ weightKg: 10, reps: 6, durationS: null });
    expect(readSet(line('', '45'), 'time')).toEqual({ weightKg: null, reps: null, durationS: 45 });
    expect(readSet(line('', '8'), 'assisted')).toBeNull();
    expect(readSet(line('20', '8'), 'assisted')).toEqual({ weightKg: 20, reps: 8, durationS: null });
  });
});

describe('what is stored', () => {
  test('ticked sets only, numbered per exercise; an exercise done twice is one run', () => {
    const exercises: DraftExercise[] = [
      { id: 1, name: 'Bench', note: ' slow ', sets: [line('40', '8', { warmup: true }), line('80', '8'), line('80', '7', { done: false })] },
      { id: 2, name: 'Row', note: '', sets: [line('60', '10')] },
      { id: 3, name: 'Bench', note: '', sets: [line('70', '10')] },
    ];
    expect(progressOf(draft(exercises))).toEqual({ done: 4, all: 5 });
    const result = setsToStore(draft(exercises), weighted);
    if (!result.ok) throw new Error(result.reason);
    expect(result.sets.map((s) => [s.exercise, s.exerciseOrder, s.setIndex, s.setType, s.weightKg, s.notes])).toEqual([
      ['Bench', 0, 0, 'warmup', 40, 'slow'],
      ['Bench', 0, 1, 'normal', 80, 'slow'],
      ['Row', 1, 0, 'normal', 60, null],
      ['Bench', 0, 2, 'normal', 70, null],
    ]);
  });

  test('nothing ticked, or a ticked set without its numbers: said, not stored', () => {
    const open = [{ id: 1, name: 'Bench', note: '', sets: [line('80', '8', { done: false })] }];
    expect(setsToStore(draft(open), weighted)).toEqual({ ok: false, reason: 'nothingDone' });
    const half = [{ id: 1, name: 'Bench', note: '', sets: [line('80', '')] }];
    expect(setsToStore(draft(half), weighted)).toEqual({ ok: false, reason: 'invalid', exercise: 'Bench' });
  });
});

describe('the lines an exercise starts with', () => {
  const suggestion = (sets: [number | null, number][], step: Suggestion['step']): Suggestion => ({
    exercise: 'Bench',
    variant: 'Upper',
    streak: 0,
    step,
    last: {
      workoutStart: '2026-12-07T18:00',
      date: '2026-12-07',
      exercise: 'Bench',
      variant: 'Upper',
      sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })),
    },
  });
  const typed = (sets: DraftSet[]) => sets.map((s) => `${s.warmup ? 'w ' : ''}${s.weight}×${s.reps}${s.done ? ' ✓' : ''}`);

  test('a step up moves the top sets; warm-ups and back-off sets stay', () => {
    const last = [stored(40, 10, { setType: 'warmup' }), stored(80, 8), stored(80, 8), stored(70, 10)];
    const up = suggestion([[80, 8], [80, 8], [70, 10]], { kind: 'weight', weightKg: 82.5, reps: 8, stepKg: 2.5 });
    expect(typed(setsFromLastTime(last, up, 'weight'))).toEqual(['w 40×10', '82.5×8', '82.5×8', '70×10']);
  });

  test('a plan to finish brings its missing sets back', () => {
    const finish = suggestion([[80, 8]], { kind: 'repeat', reason: 'finish', sets: [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 8 }] });
    expect(typed(setsFromLastTime([stored(80, 8)], finish, 'weight'))).toEqual(['80×8', '80×8']);
  });

  test('without a suggestion: last time as it was; seconds for a hold; the help of a machine is never raised', () => {
    expect(typed(setsFromLastTime([stored(null, null, { durationS: 45 })], null, 'time'))).toEqual(['×45']);
    const help = suggestion([[null, 8]], { kind: 'reps', weightKg: null, reps: 9 });
    expect(typed(setsFromLastTime([stored(20, 8)], help, 'assisted'))).toEqual(['20×9']);
  });

  test('a stored workout opens ticked; one more set copies the last', () => {
    expect(typed(setsFromStored([stored(82.5, 8)]))).toEqual(['82.5×8 ✓']);
    expect(typed([nextSet([line('80', '8', { warmup: true })])])).toEqual(['80×8']);
    expect(newExercise([{ id: 4, name: 'Row', note: '', sets: [] }], 'Bench', [])).toMatchObject({ id: 5, sets: [{ weight: '', reps: '', done: false }] });
  });
});

describe('when it was', () => {
  const now = new Date(2026, 11, 14, 19, 5);

  test('another day starts at noon, today now; a stored workout keeps its hours', () => {
    expect(moveToDay(draft([]), '2026-12-12', now).startTime).toBe('2026-12-12T12:00');
    expect(moveToDay(draft([]), '2026-12-14', now).startTime).toBe('2026-12-14T19:05');
    const edited = draft([], { editing: '2026-12-14T18:00', endTime: '2026-12-14T19:10' });
    expect(moveToDay(edited, '2026-12-13', now)).toMatchObject({ startTime: '2026-12-13T18:00', endTime: '2026-12-13T19:10' });
  });

  test('it ends with its last ticked set, on the day itself', () => {
    const at = (h: number, m: number) => new Date(2026, 11, 14, h, m).toISOString();
    expect(endOf(draft([], { lastSetAt: at(19, 4) }))).toBe('2026-12-14T19:04');
    expect(endOf(draft([]))).toBeNull();
    // Logged later for an earlier day: how long it took isn't known.
    expect(endOf(draft([], { startTime: '2026-12-12T12:00', lastSetAt: at(19, 4) }))).toBeNull();
    expect(endOf(draft([], { editing: '2026-12-14T18:00', endTime: '2026-12-14T19:10', lastSetAt: at(21, 0) }))).toBe('2026-12-14T19:10');
  });

  test('the next minute, over the hour and the day', () => {
    expect(minuteAfter('2026-12-14T18:59')).toBe('2026-12-14T19:00');
    expect(minuteAfter('2026-12-31T23:59')).toBe('2027-01-01T00:00');
  });
});

describe('finding an exercise', () => {
  const names = [
    'سحب أمامي (كيبل) Lat Pulldown (Cable)',
    'بنش بريس (بار) Bench Press (Barbell)',
    'بنش مائل (دمبل) Incline Bench Press (Dumbbell)',
    'إطالة الظهر Back Extension',
  ];
  const find = (query: string) => searchByText(names, (n) => n, query).map((n) => names.indexOf(n));

  test('every word, in any order and either language', () => {
    expect(find('bench incline')).toEqual([2]);
    expect(find('press')).toEqual([1, 2]);
    expect(find('بنش')).toEqual([1, 2]);
    expect(find('')).toEqual([0, 1, 2, 3]);
  });

  test('without the hamza and with either form of a letter', () => {
    expect(find('اطاله')).toEqual([3]);
    expect(find('أمامى')).toEqual([0]);
  });

  test('those that begin with the words come first', () => {
    expect(searchByText(['Incline Bench', 'Bench Press'], (n) => n, 'bench')).toEqual(['Bench Press', 'Incline Bench']);
  });
});
