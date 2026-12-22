import { addDays, daysBetween, type IsoDate, monthOf, weekdayOf } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { ensureLastMonthReport } from '@/core/reports/monthly';
import { coreSettings } from '@/core/settings/core-settings';
import { saveWorkout } from '@/modules/gym/repo/workouts-repo';
import { gymSettings } from '@/modules/gym/settings';
import { ensureWeeklyCheckIn } from '@/modules/health/checkin';
import { type HealthSource, runHealthSync } from '@/modules/health/healthconnect/sync';
import { dayEnergy } from '@/modules/health/logic/energy-model';
import type { RawNutritionRecord } from '@/modules/health/logic/nutrition-records';
import { saveWeight } from '@/modules/health/repo/daily-log-repo';
import { saveMeasurement } from '@/modules/health/repo/measurements-repo';
import { applySetup, applyTraining, finishSetup } from '@/modules/health/setup/apply';
import { EMPTY_DRAFT, readBody, readDay, readGoal } from '@/modules/health/setup/draft';
import { searchIfDue } from '@/modules/patterns/schedule';
import { mulberry32 } from '@/modules/patterns/stats';

type Language = 'ar' | 'en';

/**
 * An invented person who sets the app up and lives with it for a while: food,
 * a scale that wobbles with salt and water, steps, sleep and four workouts a
 * week. Everything goes in through the app's own functions, day by day, so
 * what it shows afterwards is what it would really show. For the screenshots,
 * and for a test over months instead of a handful of days.
 */
export const DEMO = {
  birthYear: 1994,
  heightCm: 178,
  startKg: 92,
  goalKg: 82,
  /** What the formulas get wrong about this body: it burns 8% less than they say. */
  trueFactor: 0.92,
} as const;

/** Kilocalories in a kilogram of the body. */
const KCAL_PER_KG = 7700;

interface DemoFood {
  en: string;
  ar: string;
  /** kcal, protein, carbs, fat, saturated fat, sugar, fiber (g), sodium (mg). */
  n: readonly [number, number, number, number, number, number, number, number];
  /** A side whose portion follows what's left of the day's calories. */
  flexible?: true;
}

const food = (en: string, ar: string, ...n: DemoFood['n']): DemoFood => ({ en, ar, n });
const side = (en: string, ar: string, ...n: DemoFood['n']): DemoFood => ({ en, ar, n, flexible: true });

const RICE = side('Basmati rice', 'رز بسمتي', 260, 5, 57, 0.6, 0.2, 0, 0.8, 4);
const BREAD = side('Whole wheat bread', 'خبز أسمر', 160, 7, 28, 2, 0.4, 3, 4, 290);
const SALAD = food('Green salad with olive oil', 'سلطة خضراء بزيت الزيتون', 120, 1.5, 7, 10, 1.4, 4, 2.5, 180);
const BREAKFASTS: readonly (readonly DemoFood[])[] = [
  [side('Oatmeal', 'شوفان', 230, 8, 39, 4, 0.8, 0.6, 6, 3), food('Milk', 'حليب', 122, 8, 12, 5, 3, 12, 0, 107), food('Banana', 'موز', 105, 1, 27, 0.4, 0.1, 14, 3, 1)],
  [food('Three eggs', 'ثلاث بيضات', 215, 19, 1, 14, 4.8, 1, 0, 210), food('Labneh', 'لبنة', 95, 5, 3, 7, 4.5, 3, 0, 240), BREAD],
];
const LUNCHES: readonly (readonly DemoFood[])[] = [
  [food('Grilled chicken breast', 'صدر دجاج مشوي', 297, 56, 0, 6.5, 1.8, 0, 0, 130), RICE, SALAD],
  [food('Lentil soup', 'شوربة عدس', 230, 14, 36, 4, 0.6, 4, 11, 620), food('Beef kofta', 'كفتة لحم', 330, 27, 5, 22, 8.6, 1, 1, 540), side('Bulgur', 'برغل', 150, 5.5, 33, 0.4, 0.1, 0, 8, 9)],
  [food('Salmon', 'سلمون', 330, 35, 0, 20, 4, 0, 0, 95), side('Boiled potatoes', 'بطاطا مسلوقة', 218, 5, 50, 0.3, 0.1, 2, 4.5, 15), SALAD],
];
const DINNERS: readonly (readonly DemoFood[])[] = [
  [food('Tuna', 'تونة', 130, 29, 0, 1, 0.2, 0, 0, 380), food('Hummus', 'حمص', 133, 6, 11, 8, 1.1, 0.3, 5, 300), BREAD],
  [food('Greek yogurt', 'لبن يوناني', 146, 20, 8, 4, 2.4, 7, 0, 72), food('Three dates', 'ثلاث تمرات', 200, 1.3, 54, 0.1, 0, 48, 5, 1), side('Almonds', 'لوز', 145, 5.3, 5.4, 12.5, 1, 1, 3, 0)],
];
const SHAWARMA = food('Chicken shawarma wrap', 'سندويش شاورما دجاج', 560, 31, 50, 25, 7, 4, 4, 1780);
const PIZZA = food('Pizza, three slices', 'بيتزا، ثلاث قطع', 760, 32, 88, 30, 13, 9, 6, 1950);
const SNACKS: readonly DemoFood[] = [
  food('Whey protein', 'واي بروتين', 120, 24, 3, 1.5, 0.8, 2, 0, 100),
  food('Apple', 'تفاحة', 95, 0.5, 25, 0.3, 0.1, 19, 4, 2),
  food('Dark chocolate', 'شوكولا داكنة', 120, 1.5, 9, 8.5, 5, 5, 2, 4),
];

interface DemoLift {
  name: string;
  kg: number | null;
  step: number;
  sets: number;
  /** Reps climb through this range, then the weight goes up. */
  reps: readonly [number, number];
}

const lift = (name: string, kg: number | null, step: number, sets: number, low: number, high: number): DemoLift => ({ name, kg, step, sets, reps: [low, high] });

/** Monday, Tuesday, Thursday, Friday. */
const WORKOUTS: readonly { weekday: number; en: string; ar: string; lifts: readonly DemoLift[] }[] = [
  {
    weekday: 1,
    en: 'Upper A',
    ar: 'علوي 1',
    lifts: [
      lift('Bench Press (Barbell)', 77.5, 2.5, 4, 5, 8),
      lift('Bent Over Row (Barbell)', 67.5, 2.5, 4, 8, 10),
      lift('Overhead Press (Barbell)', 45, 2.5, 3, 6, 8),
      lift('Lat Pulldown (Cable)', 60, 2.5, 3, 8, 12),
      lift('Lateral Raise (Dumbbell)', 10, 2, 3, 12, 15),
      lift('Triceps Rope Pushdown', 25, 2.5, 3, 10, 12),
    ],
  },
  {
    weekday: 2,
    en: 'Lower A',
    ar: 'سفلي 1',
    lifts: [
      lift('Squat (Barbell)', 95, 2.5, 4, 6, 8),
      lift('Romanian Deadlift (Barbell)', 85, 2.5, 3, 8, 10),
      lift('Leg Press (Machine)', 160, 10, 3, 10, 12),
      lift('Seated Leg Curl (Machine)', 45, 5, 3, 10, 12),
      lift('Standing Calf Raise (Machine)', 60, 5, 4, 10, 15),
    ],
  },
  {
    weekday: 4,
    en: 'Upper B',
    ar: 'علوي 2',
    lifts: [
      lift('Bench Press (Barbell)', 70, 2.5, 3, 8, 10),
      lift('Pull Up', null, 0, 4, 5, 10),
      lift('Shoulder Press (Dumbbell)', 20, 2, 3, 8, 10),
      lift('Seated Cable Row - V Grip (Cable)', 60, 2.5, 3, 8, 12),
      lift('Bicep Curl (Dumbbell)', 14, 2, 3, 10, 12),
    ],
  },
  {
    weekday: 5,
    en: 'Lower B',
    ar: 'سفلي 2',
    lifts: [
      lift('Deadlift (Barbell)', 120, 5, 3, 4, 6),
      lift('Bulgarian Split Squat (Dumbbell)', 16, 2, 3, 8, 10),
      lift('Leg Extension (Machine)', 50, 5, 3, 10, 12),
      lift('Lying Leg Curl (Machine)', 40, 2.5, 3, 10, 12),
      lift('Hanging Leg Raise', null, 0, 3, 8, 15),
    ],
  },
];

/** A moment of that day, local time. */
const at = (date: IsoDate, hour: number, minute = 0) => {
  const { year, month, day } = monthOf(date);
  return new Date(year, month - 1, day, hour, minute);
};

const round = (value: number, step: number) => Math.round(value / step) * step;

/**
 * Fills an empty database with the `days` up to today and leaves today half
 * lived: weighed, breakfast and lunch eaten, the workout still ahead.
 */
export async function seedDemo(
  db: Db,
  { today, days, language }: { today: IsoDate; days: number; language: Language },
): Promise<{
  /** What the body really weighs by now, and really burned a day over the last week: what the app can only work out. */
  kg: number;
  burn: number;
}> {
  const random = mulberry32(20270106);
  const normal = () => Math.sqrt(-2 * Math.log(Math.max(random(), 1e-9))) * Math.cos(2 * Math.PI * random());
  const start = addDays(today, -days);
  const year = monthOf(start).year;

  const answers = {
    ...EMPTY_DRAFT,
    sex: 'male' as const,
    birthYear: String(DEMO.birthYear),
    heightCm: String(DEMO.heightCm),
    weightKg: String(DEMO.startKg),
    goal: 'cut' as const,
    goalWeightKg: String(DEMO.goalKg),
    activity: 'light' as const,
    trainingDays: 4,
  };
  const body = readBody(answers, year);
  if (typeof body !== 'object') throw new Error(body);
  const goal = readGoal(answers, body, year);
  if (typeof goal !== 'object') throw new Error(goal);
  const day = readDay(answers);
  if (typeof day !== 'object') throw new Error(day);
  await applySetup(db, { body, goal, day }, start, at(start, 7, 30));
  await applyTraining(db, day);
  await finishSetup(db, at(start, 7, 35));
  await coreSettings.save(db, 'features', ['gym', 'strengthGoal']);
  await gymSettings.save(db, 'strengthGoal', { exercise: 'Bench Press (Barbell)', kg: 100 });

  // What the phone and the watch would have, filled in as the days go.
  const steps = new Map<IsoDate, number>();
  const restingHr = new Map<IsoDate, number>();
  const nights = new Map<IsoDate, { startTime: string; endTime: string }>();
  const foods = new Map<IsoDate, RawNutritionRecord[]>();
  const within = <T,>(map: ReadonlyMap<IsoDate, T>, from: IsoDate, to: IsoDate) => [...map].filter(([d]) => d >= from && d <= to);
  const total = (records: readonly RawNutritionRecord[], key: string) => records.reduce((s, r) => s + (r.amounts[key] ?? 0), 0);
  const source: HealthSource = {
    granted: new Set(['nutrition', 'steps', 'sleep', 'heartRate', 'restingHeartRate']),
    nutritionByDay: async (from, to) =>
      within(foods, from, to).map(([date, r]) => ({
        date,
        kcal: total(r, 'energy'),
        proteinG: total(r, 'protein'),
        carbsG: total(r, 'totalCarbohydrate'),
        fatG: total(r, 'totalFat'),
        sodiumMg: total(r, 'sodium') * 1000,
      })),
    foodRecords: async (from, to) => within(foods, from, to).flatMap(([, r]) => r),
    stepsByDay: async (from, to) => within(steps, from, to).map(([date, value]) => ({ date, value })),
    restingHrByDay: async (from, to) => within(restingHr, from, to).map(([date, value]) => ({ date, value })),
    sleepSessions: async (from, to) => within(nights, from, to).map(([, n]) => n),
    heartRateBpms: async (from, to) => {
      const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
      return Array.from({ length: Math.max(1, minutes) }, (_, i) => 112 + Math.round(12 * Math.sin(i / 3)));
    },
  };

  const eat = (date: IsoDate, hour: number, mealType: number, items: readonly { food: DemoFood; portion: number }[]) => {
    const list = foods.get(date) ?? [];
    foods.set(date, list);
    items.forEach(({ food: f, portion }, i) => {
      const [kcal, protein, carbs, fat, satFat, sugar, fiber, sodiumMg] = f.n;
      const g = (value: number) => Math.round(value * portion * 10) / 10;
      list.push({
        startTime: at(date, hour, i).toISOString(),
        name: f[language],
        mealType,
        origin: 'demo.food.app',
        amounts: {
          energy: Math.round(kcal * portion),
          protein: g(protein),
          totalCarbohydrate: g(carbs),
          totalFat: g(fat),
          saturatedFat: g(satFat),
          sugar: g(sugar),
          dietaryFiber: g(fiber),
          sodium: Math.round(sodiumMg * portion) / 1000,
        },
      });
    });
  };

  const done = new Map<string, { kg: number | null; reps: number }>();
  const burns: number[] = [];
  let kg: number = DEMO.startKg;
  let water = 0;
  let saltyYesterday = false;
  for (let date = start; date <= today; date = addDays(date, 1)) {
    const isToday = date === today;
    const n = daysBetween(start, date);
    const weekday = weekdayOf(date);
    const weekend = weekday === 0 || weekday === 6;

    // The night, and a heart that rests better as the weeks go; a short night costs it two beats.
    const minutes = Math.round(Math.max(320, Math.min(520, 432 + (weekend ? 25 : 0) + 34 * normal())));
    const wake = at(date, weekend ? 8 : 7, Math.round(random() * 20));
    nights.set(date, { startTime: new Date(wake.getTime() - minutes * 60_000).toISOString(), endTime: wake.toISOString() });
    restingHr.set(date, Math.round(61 - 4 * Math.min(1, n / 90) + (minutes < 390 ? 2.5 : 0) + 1.1 * normal()));

    // The scale: the body, plus water that comes and goes, plus last night's salt.
    water = 0.6 * water + 0.22 * normal() + (saltyYesterday ? 0.7 : 0);
    if (n > 0 && (isToday || random() > 0.06)) await saveWeight(db, date, round(kg + water, 0.1), at(date, 7, 40));
    if (n % 14 === 0) {
      const lost = DEMO.startKg - kg;
      const tape = (cm: number) => round(cm + 0.2 * normal(), 0.5);
      await saveMeasurement(
        db,
        {
          date,
          waistCm: tape(97 - 0.95 * lost),
          neckCm: tape(40 - 0.12 * lost),
          hipCm: null,
          chestCm: tape(106 - 0.35 * lost),
          armCm: tape(36 + 0.02 * lost),
          thighCm: tape(60 - 0.3 * lost),
          calfCm: null,
          waistState: 'relaxed',
          bowelState: null,
        },
        at(date, 7, 45),
      );
    }

    const checkIn = await ensureWeeklyCheckIn(db, date, at(date, 7, 41));
    const target = checkIn?.kcalTarget ?? 2100;

    // Training, a session missed now and then.
    const workout = WORKOUTS.find((w) => w.weekday === weekday);
    const trained = workout !== undefined && !isToday && n > 0 && random() > 0.05;
    if (trained) {
      const sets = workout.lifts.flatMap((l, exerciseOrder) => {
        const key = `${workout.en}|${l.name}`;
        const last = done.get(key);
        const badDay = minutes < 390 && random() < 0.5;
        const next = !last
          ? { kg: l.kg, reps: l.reps[0] }
          : badDay
            ? { ...last, reps: Math.max(l.reps[0] - 1, last.reps - 1) }
            : last.reps < l.reps[1]
              ? { ...last, reps: last.reps + (random() < 0.62 ? 1 : 0) }
              : last.kg === null
                ? last
                : { kg: last.kg + l.step, reps: l.reps[0] };
        done.set(key, next);
        return Array.from({ length: l.sets }, (_, setIndex) => ({
          exercise: l.name,
          setIndex,
          setType: 'normal',
          weightKg: next.kg,
          // The last sets come a rep short.
          reps: Math.max(1, next.reps - (setIndex >= 2 ? 1 : 0)),
          durationS: null,
          notes: null,
          exerciseOrder,
        }));
      });
      const hour = 18;
      const pad = (value: number) => String(value).padStart(2, '0');
      const length = 62 + Math.round(random() * 14);
      await saveWorkout(
        db,
        {
          startTime: `${date}T${pad(hour)}:10`,
          endTime: `${date}T${pad(hour + Math.floor((10 + length) / 60))}:${pad((10 + length) % 60)}`,
          title: workout[language],
          note: null,
          sets,
        },
        null,
        at(date, 20),
      );
    }

    steps.set(date, isToday ? 4310 : Math.round(Math.max(2500, (weekend ? 9800 : 7900) + (trained ? 900 : 0) + 1700 * normal())));

    // The day's food, close to the target; eating out on Fridays, and more of it now and then.
    const pickOf = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)] as T;
    const aim = target + (weekday === 5 ? 160 : 0) + (random() < 0.08 ? 420 : 0) + 85 * normal();
    const out = weekday === 5 ? SHAWARMA : weekday === 0 && random() < 0.4 ? PIZZA : null;
    const meals = [
      { hour: 8, type: 1, items: pickOf(BREAKFASTS) },
      { hour: 14, type: 2, items: isToday ? (LUNCHES[0] ?? []) : pickOf(LUNCHES) },
      { hour: 20, type: 3, items: out ? [out] : pickOf(DINNERS) },
      { hour: 17, type: 4, items: SNACKS.filter((_, i) => i < 2 || random() < 0.4) },
    ];
    const kcalOf = (flexible: boolean) => meals.flatMap((m) => m.items).reduce((s, f) => s + ((f.flexible ?? false) === flexible ? f.n[0] : 0), 0);
    const portion = Math.max(0.4, Math.min(2.6, (aim - kcalOf(false)) / Math.max(1, kcalOf(true))));
    for (const m of meals) {
      if (isToday && m.hour > 15) continue;
      eat(date, m.hour, m.type, m.items.map((f) => ({ food: f, portion: f.flexible ? round(portion, 0.05) : 1 })));
    }
    const eaten = total(foods.get(date) ?? [], 'energy');
    saltyYesterday = total(foods.get(date) ?? [], 'sodium') > 2.9;

    await runHealthSync(db, source, date, at(date, isToday ? 15 : 22));
    const energy = dayEnergy({
      date,
      weightKg: kg,
      profile: { sex: 'male', age: monthOf(date).year - DEMO.birthYear, heightCm: DEMO.heightCm },
      bodyFatPct: null,
      steps: steps.get(date) ?? 0,
      workouts: trained ? [{ minutes: 69, avgHr: 112 }] : [],
      intakeKcal: eaten,
      typicalIntakeKcal: null,
    });
    if (!isToday) {
      const burn = (energy.raw ?? 0) * DEMO.trueFactor;
      burns.push(burn);
      kg += (eaten - burn) / KCAL_PER_KG;
    }

    await ensureLastMonthReport(db, date, at(date, 22));
    // Every search reads all the days so far: the last five weeks are enough to have old and new ones.
    if (daysBetween(date, today) < 35) await searchIfDue(db, at(date, isToday ? 15 : 22, 1));
  }
  const lastWeek = burns.slice(-7);
  return { kg, burn: lastWeek.reduce((s, b) => s + b, 0) / lastWeek.length };
}
