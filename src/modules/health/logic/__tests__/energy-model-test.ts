import {
  bmrKatch,
  bmrMifflin,
  calibrationFactor,
  dayEnergy,
  driftCalibration,
  INITIAL_CALIBRATION,
  keytelKcalPerMin,
  stepsKcal,
  typicalTraining,
  updateCalibration,
  workoutNetKcal,
  workoutsByDay,
} from '../energy-model';

const man = { sex: 'male' as const, age: 30, heightCm: 175 };
const woman = { sex: 'female' as const, age: 30, heightCm: 165 };

describe('energy model', () => {
  test('BMR: Mifflin-St Jeor and Katch-McArdle', () => {
    expect(bmrMifflin(76, man)).toBeCloseTo(1708.75); // 760 + 1093.75 − 150 + 5
    expect(bmrMifflin(62, woman)).toBeCloseTo(1340.25); // 620 + 1031.25 − 150 − 161
    expect(bmrKatch(76, 18)).toBeCloseTo(370 + 21.6 * 76 * 0.82);
  });

  test('steps: 0.0005 kcal per step per kg', () => {
    expect(stepsKcal(8000, 76)).toBeCloseTo(304);
  });

  test('Keytel heart-rate formula', () => {
    expect(keytelKcalPerMin(120, 76, 30, 'male')).toBeCloseTo((-55.0969 + 0.6309 * 120 + 0.1988 * 76 + 0.2017 * 30) / 4.184);
    expect(keytelKcalPerMin(120, 62, 30, 'female')).toBeCloseTo((-20.4022 + 0.4472 * 120 - 0.1263 * 62 + 0.074 * 30) / 4.184);
  });

  test('a workout counts only the energy above rest', () => {
    const bmr = bmrMifflin(76, man);
    const withHr = workoutNetKcal({ minutes: 60, avgHr: 120 }, 76, man, bmr);
    expect(withHr.method).toBe('heartRate');
    // Light lifting: heart rate decides. 100 bpm stays under the ceiling.
    const light = workoutNetKcal({ minutes: 60, avgHr: 100 }, 76, man, bmr);
    expect(light.kcal).toBeCloseTo((keytelKcalPerMin(100, 76, 30, 'male') - bmr / 1440) * 60);
    // A high average heart rate from straining is credited at most 6 MET: 5 × 76 kg above rest.
    expect(withHr.kcal).toBeCloseTo(380);

    // No heart rate: 5 MET resistance training, minus the 1 MET of rest.
    expect(workoutNetKcal({ minutes: 60, avgHr: null }, 76, man, bmr)).toEqual({ kcal: 304, method: 'duration' });
    // A resting heart rate never makes negative burn.
    expect(workoutNetKcal({ minutes: 60, avgHr: 50 }, 76, man, bmr).kcal).toBe(0);
  });

  test('a day adds BMR + steps + workouts + 10% of what was eaten', () => {
    const day = dayEnergy({
      date: '2026-10-22',
      weightKg: 76,
      profile: man,
      bodyFatPct: null,
      steps: 8000,
      workouts: [
        { minutes: 60, avgHr: 120 },
        { minutes: 30, avgHr: null },
      ],
      intakeKcal: 2500,
      typicalIntakeKcal: 2200,
    });
    const bmr = bmrMifflin(76, man);
    const exercise = workoutNetKcal({ minutes: 60, avgHr: 120 }, 76, man, bmr).kcal + 152;

    // 90 minutes × 20 steps of the 8000 belong to the workouts, whose energy already includes them.
    const neat = stepsKcal(8000 - 1800, 76);
    expect(day).toMatchObject({ bmrMethod: 'mifflin', steps: 8000, tef: 250, workouts: 2, workoutsWithHr: 1 });
    expect(day.neat).toBeCloseTo(neat);
    expect(day.exercise).toBeCloseTo(exercise);
    expect(day.raw).toBeCloseTo(bmr + neat + exercise + 250);
  });

  test('with body fat known it switches to Katch-McArdle; without steps the day is not measurable', () => {
    const day = dayEnergy({
      date: '2026-10-22',
      weightKg: 76,
      profile: man,
      bodyFatPct: 18,
      steps: null,
      workouts: [],
      intakeKcal: null,
      typicalIntakeKcal: 2200,
    });
    expect(day).toMatchObject({ bmrMethod: 'katch', neat: null, raw: null, tef: 220 });
  });

  test('calibration: the scale-based average divided by the model average, clamped', () => {
    const days = Array.from({ length: 14 }, () => ({ raw: 2600 }));
    expect(calibrationFactor(2470, days)).toBeCloseTo(0.95);
    expect(calibrationFactor(1500, days)).toBe(0.8);
    expect(calibrationFactor(4000, days)).toBe(1.2);
    expect(calibrationFactor(2470, days.slice(0, 13))).toBeNull();
    expect(calibrationFactor(null, days)).toBeNull();
    expect(calibrationFactor(2470, [...days, { raw: null }])).toBeCloseTo(0.95);
  });

  test('walking never goes negative when a workout accounts for all the steps', () => {
    const day = dayEnergy({
      date: '2026-10-22',
      weightKg: 76,
      profile: man,
      bodyFatPct: null,
      steps: 500,
      workouts: [{ minutes: 60, avgHr: null }],
      intakeKcal: 2500,
      typicalIntakeKcal: null,
    });
    expect(day.neat).toBe(0);
  });

  test('workout minutes count once: overlaps are cut, a forgotten session stops at 3 hours', () => {
    const at = (h: number, m = 0) => new Date(2026, 9, 22, h, m).toISOString();
    const w = (start: string, end: string) => ({ date: '2026-10-22', start, end, avgHr: 120 });
    expect(workoutsByDay([w(at(18), at(19)), w(at(18, 30), at(19, 30))]).get('2026-10-22')?.map((x) => x.minutes)).toEqual([60, 30]);
    expect(workoutsByDay([w(at(1), at(23))]).get('2026-10-22')?.[0]?.minutes).toBe(180);
    // One workout fully inside another adds nothing.
    expect(workoutsByDay([w(at(18), at(20)), w(at(18, 30), at(19))]).get('2026-10-22')).toHaveLength(1);
  });
});

describe('gradual calibration', () => {
  test('moves toward the measurement, but not all the way', () => {
    const next = updateCalibration(INITIAL_CALIBRATION, 1.1, 0.03);
    expect(next.factor).toBeGreaterThan(1);
    expect(next.factor).toBeLessThan(1.1);
    expect(next.updates).toBe(1);
  });

  test('a noisy measurement moves it less than a clean one', () => {
    const clean = updateCalibration(INITIAL_CALIBRATION, 1.1, 0.02);
    const noisy = updateCalibration(INITIAL_CALIBRATION, 1.1, 0.1);
    expect(noisy.factor - 1).toBeLessThan((clean.factor - 1) / 2);
  });

  test('the same evidence, week after week, converges; once settled, one odd week moves it little', () => {
    let s = INITIAL_CALIBRATION;
    for (let i = 0; i < 12; i++) s = updateCalibration(s, 1.1, 0.03);
    expect(s.factor).toBeCloseTo(1.1, 2);
    const odd = updateCalibration(s, 0.9, 0.03);
    // The odd week is 20% away; it moves the factor by well under half of that.
    expect(s.factor - odd.factor).toBeLessThan(0.1);
    expect(odd.factor).toBeGreaterThan(1.05);
  });

  test('a week without data keeps the factor and only loses certainty', () => {
    const s = updateCalibration(INITIAL_CALIBRATION, 1.1, 0.03);
    const later = driftCalibration(s);
    expect(later.factor).toBe(s.factor);
    expect(later.variance).toBeGreaterThan(s.variance);
    expect(later.updates).toBe(s.updates);
  });
});

describe('the usual training, for the days not imported yet', () => {
  // Four weeks of Mon/Tue/Thu/Fri up to Friday 10-23; one Wednesday extra, one long day on 22 Oct.
  const days = [5, 6, 8, 9, 12, 13, 14, 15, 16, 19, 20, 22, 23].map((d) => `2026-10-${String(d).padStart(2, '0')}`);
  const workouts = new Map(days.map((date) => [date, [{ minutes: date === '2026-10-22' ? 150 : 75, avgHr: date === '2026-10-22' ? 140 : 120 }]]));

  test('the weekdays trained in at least half of the last 4 weeks, and a median day', () => {
    const t = typicalTraining(workouts, '2026-10-23');
    expect([...(t?.weekdays ?? [])].sort()).toEqual([1, 2, 4, 5]);
    expect(t?.session).toEqual({ minutes: 75, avgHr: 120 });
  });

  test('no heart rate on most days: the duration alone', () => {
    const noHr = new Map([...workouts].map(([date, list]) => [date, list.map((w) => ({ ...w, avgHr: date < '2026-10-20' ? null : w.avgHr }))]));
    expect(typicalTraining(noHr, '2026-10-23')?.session.avgHr).toBeNull();
  });

  test('nothing trained in the 4 weeks before: nothing to go on', () => {
    expect(typicalTraining(workouts, '2026-12-31')).toBeNull();
  });
});
