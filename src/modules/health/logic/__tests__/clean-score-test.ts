import { cleanScore, dayNutrients, type Food, foodFlags, foodKind, zoneOf } from '../clean-score';

const food = (name: string | null, kcal: number, over: Partial<Food> = {}): Food => ({
  name,
  kcal,
  proteinG: null,
  satFatG: null,
  transFatG: null,
  sugarG: null,
  fiberG: null,
  sodiumMg: null,
  ...over,
});

/** A whole-food day of 2500 kcal: nothing to take off, 16 g of fibre. */
const base = () => [
  food('Chicken breast', 900, { proteinG: 160, satFatG: 5, transFatG: 0.1, sugarG: 0, fiberG: 0, sodiumMg: 900 }),
  food('Basmati Rice, Cooked in Salted Water', 1000, { proteinG: 20, satFatG: 1, transFatG: 0, sugarG: 1, fiberG: 4, sodiumMg: 1200 }),
  food('Lentils', 600, { proteinG: 40, satFatG: 1, transFatG: 0, sugarG: 4, fiberG: 12, sodiumMg: 300 }),
];
const score = (foods: Food[]) => cleanScore(foods).score;

describe('what a food is', () => {
  test.each([
    ['Basmati Rice, Cooked in Salted Water', 'whole'],
    ['Dates, Medjool', 'whole'],
    ['Emmental Cheese', 'whole'],
    ['Sweet Potato, Baked', 'whole'],
    ['Oatmeal', 'whole'],
    ['Whole Milk', 'whole'],
    ['شوفان مع حليب', 'whole'],
    ['Potato Chips', 'processed'],
    ['Fried Chicken', 'processed'],
    ['Chocolate Milk', 'processed'],
    ['Digestive Biscuits', 'processed'],
    ['بطاطا مقلية', 'processed'],
    ['Hummus', 'other'],
    [null, 'other'],
  ] as const)('%s: %s', (name, kind) => {
    expect(foodKind(name)).toBe(kind);
  });
});

describe('the clean-eating score', () => {
  test('a whole-food day is 100, salted rice and all', () => {
    expect(score(base())).toBe(100);
  });

  test('natural trans fat up to 1.2 g is free; above, it costs gently', () => {
    const meat = (trans: number) => [...base(), food('Beef steak', 400, { proteinG: 50, transFatG: trans })];
    expect(score(meat(1.1))).toBe(100);
    // 2.2 g in all: 1 g over the 1.2 g, 5 points.
    expect(cleanScore(meat(2.1)).fats.points).toBeCloseTo(-5);
  });

  test('trans fat from sweets and bakery is the industrial kind: 10 points for every 0.5 g started', () => {
    expect(cleanScore([...base(), food('Croissant', 230, { transFatG: 0.3 })]).fats.points).toBe(-10);
    expect(cleanScore([...base(), food('Donut', 300, { transFatG: 0.6 })]).fats.points).toBe(-20);
  });

  test('saturated fat: free to 14% of the calories, then 1 point every 2 g', () => {
    // 14% of 2500 kcal is 38.9 g; the day has 7 g, so 35.9 g more is 3.9 g over.
    const fatty = cleanScore([...base(), food('Lamb chops', 1, { satFatG: 35.9 })]);
    expect(fatty.fats.satFatLimitG).toBeCloseTo(38.9, 1);
    expect(fatty.fats.points).toBeCloseTo(-2, 0);
  });

  test('sugar from dates, fruit, milk and rice never counts', () => {
    const sweetWhole = [...base(), food('Dates', 400, { sugarG: 90, fiberG: 7 }), food('Milk', 300, { sugarG: 36, proteinG: 24 })];
    expect(cleanScore(sweetWhole).sugar).toMatchObject({ points: 0, status: 'ok' });
  });

  test('sugar from other foods counts over 90 g; from processed ones over 25 g; the stricter wins', () => {
    expect(cleanScore([...base(), food('Granola', 600, { sugarG: 100 })]).sugar.points).toBe(-5);
    const sweets = cleanScore([...base(), food('Chocolate bar', 250, { sugarG: 35 })]);
    expect(sweets.sugar).toMatchObject({ points: -5, processedG: 35 });
    expect(cleanScore([...base(), food('Cola', 300, { sugarG: 200 })]).sugar.points).toBe(-15);
  });

  test('fibre: under 12 g costs up to 5; from 20 g it adds 1 up to 5 at 30 g', () => {
    const withFiber = (g: number) => cleanScore([...base().map((f) => ({ ...f, fiberG: 0 })), food('Salad', 1, { fiberG: g })]).fiber.points;
    expect(withFiber(12)).toBe(0);
    expect(withFiber(6)).toBeCloseTo(-2.5);
    expect(withFiber(0)).toBe(-5);
    expect(withFiber(16)).toBe(0);
    expect(withFiber(20)).toBe(1);
    expect(withFiber(25)).toBe(3);
    expect(withFiber(30)).toBe(5);
    expect(withFiber(40)).toBe(5);
  });

  test('sodium: fine to 3 g, costs from 3.2 g, at most 15 points from 4.5 g', () => {
    const salt = (mg: number) => cleanScore([...base(), food('Salt', 0, { sodiumMg: mg - 2400 })]).sodium;
    expect(salt(3000)).toMatchObject({ status: 'ok', points: 0 });
    expect(salt(3100)).toMatchObject({ status: 'warning', points: 0 });
    expect(salt(3850).points).toBeCloseTo(-7.5);
    expect(salt(6000).points).toBe(-15);
  });

  test('what the food app did not send is marked, never guessed', () => {
    const s = cleanScore([food('Something', 500)]);
    expect([s.fats.status, s.sodium.status, s.sugar.status, s.fiber.status]).toEqual(['missing', 'missing', 'missing', 'missing']);
    expect(s.score).toBe(100);
  });

  test('zones: 80 and over is the clean bulk, under 65 is too much processed food', () => {
    expect([zoneOf(100), zoneOf(80), zoneOf(79), zoneOf(65), zoneOf(64)]).toEqual(['clean', 'clean', 'watch', 'watch', 'dirty']);
  });
});

describe('which foods pulled it down', () => {
  test('whole foods never do, however salty the day or fatty the cheese', () => {
    expect(foodFlags(food('Basmati Rice, Cooked in Salted Water', 200, { sodiumMg: 800 }), 5000)).toEqual([]);
    expect(foodFlags(food('Emmental Cheese', 380, { proteinG: 28, satFatG: 18, transFatG: 1 }), 2500)).toEqual([]);
    expect(foodFlags(food('Dates', 280, { sugarG: 63 }), 2500)).toEqual([]);
  });

  test('processed foods always do, with what makes them so', () => {
    expect(foodFlags(food('Digestive Biscuits', 300, { sugarG: 10, satFatG: 6 }), 2500)).toEqual(['processed']);
    expect(foodFlags(food('Cola', 140, { sugarG: 39 }), 2500)).toEqual(['processed', 'sugar']);
  });

  test('anything else only when the nutrients leave no doubt', () => {
    expect(foodFlags(food('Butter', 100, { satFatG: 7.2 }), 2500)).toEqual(['satFat']);
    expect(foodFlags(food('Iced tea', 90, { sugarG: 22 }), 2500)).toEqual(['sugar']);
    expect(foodFlags(food('Hummus', 170, { satFatG: 1.5, proteinG: 5, sodiumMg: 300 }), 2500)).toEqual([]);
    expect(foodFlags(food('A bite', 15, { sugarG: 15 }), 2500)).toEqual([]);
  });

  test('salt counts against a food that is not whole, and only on a salty day', () => {
    const salty = food('Instant noodles', 400, { sodiumMg: 1600 });
    expect(foodFlags(salty, 3000)).toEqual([]);
    expect(foodFlags(salty, 3600)).toEqual(['sodium']);
  });
});

test('a day is the sum of its foods; a nutrient no food sent stays unknown', () => {
  const d = dayNutrients([food('a', 100, { sugarG: 10 }), food('b', 200, { sugarG: 5, sodiumMg: 300 })]);
  expect(d).toEqual({ kcal: 300, proteinG: null, satFatG: null, transFatG: null, sugarG: 15, fiberG: null, sodiumMg: 300 });
});
