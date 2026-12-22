import { asleepMinutes, restingHrFromSamples, sleepByWakeDay } from '../daily-health';

/** ISO instant for a local time on October 2026. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

describe('sleep', () => {
  test('asleepMinutes subtracts awake and out-of-bed stages', () => {
    const minutes = asleepMinutes({
      startTime: at(22, 23, 30),
      endTime: at(23, 7, 0),
      stages: [
        { startTime: at(22, 23, 30), endTime: at(23, 3, 0), stage: 4 }, // light
        { startTime: at(23, 3, 0), endTime: at(23, 3, 20), stage: 1 }, // awake
        { startTime: at(23, 3, 20), endTime: at(23, 6, 50), stage: 5 }, // deep
        { startTime: at(23, 6, 50), endTime: at(23, 7, 0), stage: 3 }, // out of bed
      ],
    });
    expect(minutes).toBe(450 - 20 - 10);
  });

  test('without stages the whole session counts', () => {
    expect(asleepMinutes({ startTime: at(22, 23, 0), endTime: at(23, 6, 30) })).toBe(450);
  });

  test('a night counts for the morning it ends; a nap the same day adds minutes but not its times', () => {
    const nights = sleepByWakeDay([
      { startTime: at(23, 14, 0), endTime: at(23, 14, 30) }, // nap
      { startTime: at(22, 23, 30), endTime: at(23, 7, 0) },
      { startTime: at(23, 23, 0), endTime: at(24, 6, 0) },
    ]);
    expect(nights).toEqual([
      { date: '2026-10-23', minutes: 450 + 30, start: at(22, 23, 30), end: at(23, 7, 0) },
      { date: '2026-10-24', minutes: 420, start: at(23, 23, 0), end: at(24, 6, 0) },
    ]);
  });

  test('a night split by a short wake-up is one window', () => {
    const [night] = sleepByWakeDay([
      { startTime: at(22, 23, 0), endTime: at(23, 3, 0) },
      { startTime: at(23, 3, 40), endTime: at(23, 8, 0) },
    ]);
    expect(night).toMatchObject({ start: at(22, 23, 0), end: at(23, 8, 0), minutes: 240 + 260 });
  });
});

describe('restingHrFromSamples', () => {
  test('averages the lowest 10% (at least 5) of plausible samples', () => {
    const bpms = [...Array.from({ length: 45 }, () => 70), 52, 53, 54, 55, 56];
    expect(restingHrFromSamples(bpms)).toBe(54);
  });

  test('ignores sensor glitches outside 30–220 bpm', () => {
    expect(restingHrFromSamples([0, 0, 255, 60, 61, 62, 63, 64])).toBe(62);
  });

  test('null with too few samples', () => {
    expect(restingHrFromSamples([60, 61, 62])).toBeNull();
  });
});
