import { addDays, type IsoDate } from '@/core/dates';
import { SAMPLE } from '@/test-utils/sample-bulk';

import type { WeighIn } from '../../types';
import {
  type DayFood,
  deviations,
  type Episode,
  episodeOn,
  episodesOf,
  episodesUpTo,
  guardReplay,
  likelyCauses,
  MAX_EPISODE_DAYS,
  pushedByEpisode,
  robustLine,
  weekVsTrend,
} from '../fluctuation';

const START = '2026-02-01';
const day = (n: number) => addDays(START, n);

/** A steady bulk with a small repeating wobble, plus whatever `extra` adds. */
function scale(days: number, extra: (n: number) => number = () => 0): WeighIn[] {
  const wobble = [0.1, -0.15, 0.05, 0.15, -0.1, -0.05, 0.1];
  return Array.from({ length: days }, (_, n) => ({
    date: day(n),
    weightKg: 75 + n * 0.04 + (wobble[n % wobble.length] ?? 0) + extra(n),
  }));
}
const episodes = (weighIns: WeighIn[]) => episodesOf(deviations(weighIns));

describe('the line', () => {
  test('an outlier does not bend it', () => {
    const points = Array.from({ length: 15 }, (_, x) => ({ x, y: 75 + x * 0.05 + (x === 7 ? 3 : 0) }));
    const { slope, intercept } = robustLine(points);
    expect(slope).toBeCloseTo(0.05);
    expect(intercept).toBeCloseTo(75);
  });

  test('no judgement before 2 weeks of weights', () => {
    expect(deviations(scale(10))).toEqual([]);
    expect(deviations(scale(20)).length).toBeGreaterThan(0);
  });
});

describe('sudden moves', () => {
  test('a steady bulk is not one', () => {
    expect(episodes(scale(60))).toEqual([]);
  });

  test('a one-day spike is, and only that day', () => {
    const found = episodes(scale(40, (n) => (n === 30 ? 1.5 : 0)));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ from: day(30), to: day(30), direction: 'up' });
    expect(found[0]?.peakKg).toBeCloseTo(1.5, 0);
  });

  test('a few days of retention are one episode, and it ends when the weight is back', () => {
    const found = episodes(scale(40, (n) => (n >= 28 && n <= 31 ? 1.2 : 0)));
    expect(found).toHaveLength(1);
    expect(found[0]?.dates).toEqual([day(28), day(29), day(30), day(31)]);
  });

  test('downward too', () => {
    expect(episodes(scale(40, (n) => (n === 30 || n === 31 ? -1.2 : 0)))[0]).toMatchObject({ direction: 'down', from: day(30) });
  });

  test('a day missed in the middle does not split it', () => {
    const weighIns = scale(40, (n) => (n >= 28 && n <= 31 ? 1.2 : 0)).filter((w) => w.date !== day(29));
    expect(episodes(weighIns)).toHaveLength(1);
  });

  test('a move that stays is a change in weight, even as the line catches up with it', () => {
    const stays = scale(70, (n) => (n >= 30 ? 1.5 : 0));
    const flagged = episodes(stays).flatMap((e) => e.dates);
    expect(flagged).toEqual([]);
  });

  test('until a week has passed it is only provisional, then it stops counting as temporary', () => {
    const stays = scale(70, (n) => (n >= 30 ? 1.5 : 0));
    expect(episodeOn(stays, day(33))).toMatchObject({ from: day(30), direction: 'up' });
    expect(episodeOn(stays, day(30 + MAX_EPISODE_DAYS - 1))).not.toBeNull();
    expect(episodeOn(stays, day(30 + MAX_EPISODE_DAYS))).toBeNull();
  });

  test('a slow drift across the line is not a jump', () => {
    // Half a kilo a week faster than before: never sudden.
    const drift = scale(70, (n) => (n >= 30 ? (n - 30) * 0.07 : 0));
    expect(episodes(drift)).toEqual([]);
  });

  test('a noisier scale needs a bigger move', () => {
    const noisy = (n: number) => (n % 2 ? 0.5 : -0.5);
    const weighIns = scale(70, (n) => noisy(n) + (n === 60 ? 1.1 : 0));
    expect(episodes(weighIns).flatMap((e) => e.dates)).not.toContain(day(60));
    expect(episodes(scale(70, (n) => (n === 60 ? 1.1 : 0))).flatMap((e) => e.dates)).toContain(day(60));
  });

  test('in three weeks of a slow gain, it finds the one bump that came back', () => {
    const found = episodes(SAMPLE.weights.map((weightKg, i) => ({ date: addDays(SAMPLE.start, i), weightKg })));
    // 76.3 and 76.4 on 21–22 Oct, back to 75.5 on the 23rd.
    expect(found.flatMap((e) => e.dates)).toEqual(['2026-10-21', '2026-10-22']);
    expect(found[0]?.direction).toBe('up');
  });
});

describe('the current episode', () => {
  const spike = scale(40, (n) => (n === 30 ? 1.5 : 0));

  test('it sees only the data up to that day', () => {
    expect(episodeOn(spike, day(29))).toBeNull();
    expect(episodeOn(spike, day(30))).toMatchObject({ from: day(30) });
  });

  test('it fades after a couple of days without a move', () => {
    expect(episodeOn(spike, day(32))).not.toBeNull();
    expect(episodeOn(spike, day(33))).toBeNull();
  });

  test('a review of an older week can ask for episodes from further back', () => {
    expect(episodesUpTo(spike, day(39), day(25)).map((e) => e.from)).toEqual([day(30)]);
  });
});

describe('the week against its trend', () => {
  test('in line with where the weeks before were heading', () => {
    const v = weekVsTrend(scale(40), day(39));
    expect(Math.abs(v?.gapKg ?? 9)).toBeLessThan(0.1);
    expect(v?.kgPerWeek).toBeCloseTo(0.28, 1);
  });

  test('a week above it says by how much', () => {
    expect(weekVsTrend(scale(40, (n) => (n >= 33 ? 0.8 : 0)), day(39))?.gapKg).toBeCloseTo(0.8, 0);
  });

  test('needs 14 days before and 4 weigh-ins in the week', () => {
    expect(weekVsTrend(scale(15), day(14))).toBeNull();
    expect(weekVsTrend(scale(40).filter((w) => w.date <= day(30) || w.date >= day(38)), day(39))).toBeNull();
  });
});

const up: Episode = {
  from: day(30),
  to: day(30),
  direction: 'up',
  peakKg: 1,
  lastKg: 1,
  limitKg: 0.8,
  dates: [day(30)],
};

describe('the guard', () => {
  test('only what the move would push: more on the scale asks for less food', () => {
    expect(pushedByEpisode(up, -100)).toBe(true);
    expect(pushedByEpisode(up, 100)).toBe(false);
    expect(pushedByEpisode(up, 0)).toBe(false);
    expect(pushedByEpisode({ ...up, direction: 'down' }, 100)).toBe(true);
    expect(pushedByEpisode({ ...up, direction: 'down' }, -100)).toBe(false);
  });

  test('the replay reports what it would have done on the real weeks', () => {
    const weighIns = scale(70, (n) => (n === 41 ? 1.5 : 0));
    const week = (n: number, kcalTarget: number | null, previousTarget: number | null) => ({
      weekStart: day(n),
      kcalTarget,
      previousTarget,
    });
    const replay = guardReplay(
      [
        week(21, 2800, null), // The first: nothing to hold.
        week(28, 2800, 2800),
        week(35, 2850, 2800),
        week(42, 2780, 2850), // The day after the spike, and the target fell.
        week(49, 2700, 2780), // No spike around: it stands.
      ],
      weighIns,
    );
    expect(replay.weeks).toBe(4);
    expect(replay.enough).toBe(true);
    expect(replay.held.map((h) => h.weekStart)).toEqual([day(42)]);
    expect(replay.held[0]?.changeKcal).toBe(-70);
  });

  test('too few weeks to go on', () => {
    expect(guardReplay([{ weekStart: day(21), kcalTarget: 2800, previousTarget: 2800 }], scale(30)).enough).toBe(false);
  });
});

describe('likely causes', () => {
  function foodWith(over: (n: number) => Partial<DayFood> = () => ({})): Map<IsoDate, DayFood> {
    const food = new Map<IsoDate, DayFood>();
    for (let n = 5; n <= 31; n++) food.set(day(n), { kcal: 2800, carbsG: 300, sodiumMg: 3000, ...over(n) });
    return food;
  }
  const cause = (list: ReturnType<typeof likelyCauses>, kind: string) => list.find((c) => c.kind === kind);

  test('a carb day big enough to explain it is the strongest lead', () => {
    const causes = likelyCauses(up, foodWith((n) => (n === 29 ? { carbsG: 500 } : {})), 2500);
    expect(causes[0]?.kind).toBe('carbs');
    expect(cause(causes, 'carbs')).toMatchObject({ confidence: 'high' });
    expect(cause(causes, 'carbs')?.explainsKg).toBeCloseTo(0.8);
  });

  test('carbs that did not change are not mentioned', () => {
    expect(cause(likelyCauses(up, foodWith(), 2500), 'carbs')).toBeUndefined();
  });

  test('sodium is sized the same way, and absent data says so instead of guessing', () => {
    const salty = likelyCauses(up, foodWith((n) => (n === 29 ? { sodiumMg: 6000 } : {})), 2500);
    expect(cause(salty, 'sodium')).toMatchObject({ confidence: 'high' });
    expect(cause(salty, 'sodium')?.explainsKg).toBeCloseTo(0.93);
    const saltier = likelyCauses(up, foodWith((n) => (n === 29 ? { sodiumMg: 4200 } : {})), 2500);
    expect(cause(saltier, 'sodium')).toMatchObject({ confidence: 'medium' });

    const none = likelyCauses(up, foodWith(() => ({ sodiumMg: null })), 2500);
    expect(cause(none, 'sodium')).toEqual({ kind: 'sodium', confidence: 'low', explainsKg: null });

    expect(cause(likelyCauses(up, foodWith(), 2500), 'sodium')).toBeUndefined();
  });

  test('the gut always stays possible, since bowel movements are never logged', () => {
    expect(cause(likelyCauses(up, foodWith(), 2500), 'gut')).toMatchObject({ confidence: 'low' });
    expect(cause(likelyCauses(up, new Map(), 2500), 'gut')).toEqual({ kind: 'gut', confidence: 'low', explainsKg: null });
  });

  test('a big jump can not be fat: the food only sizes a small part of it', () => {
    const real = cause(likelyCauses(up, foodWith(), 2500), 'realChange');
    // Two days at +300 kcal.
    expect(real?.explainsKg).toBeCloseTo(600 / 7700);
    expect(real?.confidence).toBe('low');
  });

  test('when the food can explain it, real change is not ruled out', () => {
    const feast = foodWith((n) => (n === 28 || n === 29 ? { kcal: 7000 } : {}));
    const real = cause(likelyCauses(up, feast, 2500), 'realChange');
    expect(real?.confidence).toBe('high');
  });

  test('a long move leans towards real, whatever the food says', () => {
    const long = { ...up, to: day(35), dates: [day(30), day(35)] };
    expect(cause(likelyCauses(long, foodWith(), 2500), 'realChange')?.confidence).toBe('medium');
  });

  test('no expenditure known: no claim about real change', () => {
    expect(cause(likelyCauses(up, foodWith(), null), 'realChange')).toBeUndefined();
  });

  test('a one-day move near the limit is most likely ordinary scatter', () => {
    expect(cause(likelyCauses(up, foodWith(), 2500), 'dailyNoise')?.confidence).toBe('high');
    expect(cause(likelyCauses({ ...up, peakKg: 3 }, foodWith(), 2500), 'dailyNoise')?.confidence).toBe('medium');
    const long = { ...up, to: day(33), dates: [day(30), day(33)] };
    expect(cause(likelyCauses(long, foodWith(), 2500), 'dailyNoise')?.confidence).toBe('low');
  });

  test('a morning weight is not blamed on food eaten after it', () => {
    // Today's log is unfinished: it must not look like a very light day behind a drop.
    const down = { ...up, direction: 'down' as const };
    const food = foodWith((n) => (n === 30 ? { kcal: 400, carbsG: 20 } : {}));
    const causes = likelyCauses(down, food, 2500);
    expect(cause(causes, 'carbs')).toBeUndefined();
    expect(cause(causes, 'realChange')?.explainsKg).toBe(0);
  });

  test('strongest evidence first', () => {
    const causes = likelyCauses(up, foodWith((n) => (n === 29 ? { carbsG: 500 } : {})), 2500);
    const order = { high: 0, medium: 1, low: 2 };
    const ranks = causes.map((c) => order[c.confidence]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});
