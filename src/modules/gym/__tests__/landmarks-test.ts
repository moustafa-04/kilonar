import { addDays } from '@/core/dates';

import { exerciseLabel, inAnotherLanguage, isLifting, logKindOf, muscleOf, musclesByKeyword, musclesOf } from '../catalog';
import { EXERCISES } from '../exercises';
import { volumeRadar, volumeSummary, volumeZone } from '../logic/landmarks';
import type { SetRow } from '../logic/strength';

const TO = '2026-10-23';

function sets(date: string, exercise: string, count: number, setType = 'normal'): SetRow[] {
  return Array.from({ length: count }, (_, i) => ({
    workoutStart: `${date}T18:00`,
    date,
    title: 'ثلاثاء',
    exercise,
    setIndex: i,
    setType,
    weightKg: 50,
    reps: 10,
  }));
}

const shares = (exercise: string) => Object.fromEntries(musclesOf(exercise).map((m) => [m.muscle, m.share]));

describe('which muscles a set counts for', () => {
  test('compound presses and pulls: the target in full, the helpers at half', () => {
    expect(shares('Incline Bench Press (Dumbbell)')).toEqual({ chest: 1, triceps: 0.5, frontDelts: 0.5 });
    expect(shares('Lat Pulldown (Cable)')).toEqual({ back: 1, biceps: 0.5, rearDelts: 0.5 });
    expect(shares('Seated Shoulder Press (Machine)')).toEqual({ frontDelts: 1, sideDelts: 0.5, triceps: 0.5 });
  });

  test('the deadlift counts in full for the legs and the lower back, at half for traps and grip', () => {
    expect(shares('Deadlift (Barbell)')).toEqual({ hamstrings: 1, glutes: 1, lowerBack: 1, traps: 0.5, forearms: 0.5 });
    expect(muscleOf('Deadlift (Barbell)')).toBe('hamstrings');
  });

  test('isolation counts for its own muscle only; a hammer grip also works the forearm', () => {
    expect(shares('Bicep Curl (Cable)')).toEqual({ biceps: 1 });
    expect(shares('Lateral Raise (Cable)')).toEqual({ sideDelts: 1 });
    expect(shares('Overhead Triceps Extension (Cable)')).toEqual({ triceps: 1 });
    expect(shares('Hammer Curl (Dumbbell)')).toEqual({ biceps: 1, forearms: 0.5 });
  });

  test('every exercise of the catalog is guessed the same from its name, so a new machine of the same kind counts the same', () => {
    for (const { name } of EXERCISES) expect([name, musclesByKeyword(name)]).toEqual([name, musclesOf(name)]);
  });

  test('the catalog: no name twice, in either language', () => {
    const names = EXERCISES.map((e) => e.name);
    const labels = EXERCISES.map((e) => e.ar);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    expect(labels.filter((n, i) => labels.indexOf(n) !== i)).toEqual([]);
  });

  test('cardio and stretching are no lifting; everything in the catalog is', () => {
    expect(['Treadmill', 'Running', 'Stair Machine (Steps)', 'Burpee Broad Jumps', 'Warm Up'].filter(isLifting)).toEqual([]);
    expect(EXERCISES.filter((e) => !isLifting(e.name))).toEqual([]);
  });

  test('an export in another language is noticed; a few names of one’s own are not', () => {
    expect(inAnotherLanguage(['Bankdrücken (Langhantel)', 'Kniebeuge (Langhantel)', 'Running'])).toBe(true);
    expect(inAnotherLanguage(['Bench Press (Barbell)', 'Squat (Barbell)', 'My Own Machine'])).toBe(false);
    expect(inAnotherLanguage(['Running'])).toBe(false);
  });

  test('how a set is written down, and the name on screen', () => {
    expect(logKindOf('Bench Press (Barbell)')).toBe('weight');
    expect(logKindOf('Plank')).toBe('time');
    expect(logKindOf('Chest Dip (Assisted)')).toBe('assisted');
    expect(exerciseLabel('Bench Press (Barbell)')).toMatch(/[\u0600-\u06ff]/);
    expect(exerciseLabel('My Own Machine')).toBe('My Own Machine');
  });

  test.each([
    ['Chest Dip', 'chest'],
    ['Triceps Dip', 'triceps'],
    ['Triceps Kickback (Dumbbell)', 'triceps'],
    ['Hip Thrust (Barbell)', 'glutes'],
    ['Shrug (Dumbbell)', 'traps'],
    ['Pull Up', 'back'],
    ['Hack Squat (Machine)', 'quads'],
    ['Stiff Leg Deadlift', 'hamstrings'],
    ['Single Arm Tricep Extension (Dumbbell)', 'triceps'],
    ['Handstand Push Up', 'frontDelts'],
    ['Plate Squeeze (Svend Press)', 'chest'],
    ['Clean and Jerk', 'hamstrings'],
    ['Thruster (Barbell)', 'quads'],
    ['Glute Ham Raise', 'hamstrings'],
    ['Front Lever Raise', 'back'],
    ['Cable Core Pallof Press', 'abs'],
    ['Suitcase Carry (Dumbbell)', 'forearms'],
    ['Lying Neck Curls', 'other'],
    ['Something New', 'other'],
  ])('a new name: %s → %s', (exercise, muscle) => {
    expect(muscleOf(exercise)).toBe(muscle);
  });
});

describe('volume landmarks', () => {
  test.each([
    [0, 'maintenance'],
    [5.5, 'maintenance'],
    [6, 'mev'],
    [9.5, 'mev'],
    [10, 'mav'],
    [18, 'mav'],
    [18.5, 'over'],
  ] as const)('%s sets a week: %s', (n, zone) => {
    expect(volumeZone(n)).toBe(zone);
  });

  test('a week: direct and helper sets add up per muscle; warm-ups do not count', () => {
    const rows = [
      ...sets('2026-10-19', 'Incline Bench Press (Dumbbell)', 4),
      ...sets('2026-10-19', 'Incline Bench Press (Dumbbell)', 2, 'warmup'),
      ...sets('2026-10-22', 'Chest Press (Machine)', 4),
      ...sets('2026-10-22', 'Triceps Rope Pushdown', 6),
    ];
    const triceps = volumeRadar(rows, addDays(TO, -6), TO).muscles.find((m) => m.muscle === 'triceps');
    expect(triceps).toMatchObject({ sets: 10, direct: 6, helper: 4, zone: 'mav' });
  });

  test('four weeks are averaged per week', () => {
    const rows = [0, 7, 14, 21].flatMap((d) => sets(addDays(TO, -d), 'Lat Pulldown (Cable)', 3));
    const back = volumeRadar(rows, addDays(TO, -27), TO).muscles.find((m) => m.muscle === 'back');
    expect(back).toMatchObject({ sets: 3, zone: 'maintenance' });
  });

  test('core muscles show at zero; others only when trained directly lately or worked this week', () => {
    const rows = [
      ...sets(addDays(TO, -20), 'Seated Calf Raise', 3),
      ...sets(TO, 'Squat (Barbell)', 4),
      ...sets(addDays(TO, -60), 'Crunch (Machine)', 3),
    ];
    const radar = volumeRadar(rows, addDays(TO, -6), TO);
    const shown = Object.fromEntries(radar.muscles.map((m) => [m.muscle, m.tracked]));
    expect(shown).toMatchObject({ chest: true, hamstrings: true, calves: true, quads: true, glutes: false });
    expect(shown).not.toHaveProperty('abs');
    expect(shown).not.toHaveProperty('frontDelts');
  });

  test('the summary: muscles in MAV, too much, and what a tracked muscle lacks; helper-only muscles are not nudged', () => {
    const rows = [
      ...sets(TO, 'Incline Bench Press (Dumbbell)', 12),
      ...sets(TO, 'Seated Shoulder Press (Machine)', 14),
      ...sets(TO, 'Lat Pulldown (Cable)', 12),
      ...sets(TO, 'Squat (Barbell)', 3),
      ...sets(TO, 'Seated Leg Curl (Machine)', 6),
    ];
    const s = volumeSummary(volumeRadar(rows, addDays(TO, -6), TO));
    expect(s.inMav).toEqual(['chest', 'back', 'triceps']);
    expect(s.over.map((m) => [m.muscle, m.sets])).toEqual([['frontDelts', 20]]);
    // Glutes get 1.5 helper sets from the squats but are not trained directly: no nudge.
    expect(s.short).toEqual([{ muscle: 'quads', toMev: 3 }]);
  });

  test('an exercise no rule knows is listed, not guessed', () => {
    const radar = volumeRadar(sets(TO, 'Shoulder Taps', 3), addDays(TO, -6), TO);
    expect(radar.unmapped).toEqual(['Shoulder Taps']);
    expect(radar.lastTrained).toBe(TO);
  });

  test('no training in the window: empty, and the last day trained before it', () => {
    const radar = volumeRadar(sets(addDays(TO, -10), 'Lat Pulldown (Cable)', 3), addDays(TO, -6), TO);
    expect(volumeSummary(radar).empty).toBe(true);
    expect(radar.lastTrained).toBe(addDays(TO, -10));
  });
});
