/** A day's or a food's nutrients; null when the food app didn't send it. */
export interface Nutrients {
  kcal: number;
  proteinG: number | null;
  satFatG: number | null;
  transFatG: number | null;
  sugarG: number | null;
  fiberG: number | null;
  sodiumMg: number | null;
}

/** One food as logged: its name decides whether it's a whole food or a processed one. */
export interface Food extends Nutrients {
  name: string | null;
}

export type FoodKind = 'whole' | 'processed' | 'other';

/**
 * Health Connect sends a food's name and nutrients, never its ingredients, so
 * the name is the best sign of what it is. Processed words come first: fried
 * chicken, chocolate milk and potato chips are processed, sweet potato isn't.
 */
const PROCESSED = [
  'biscuit', 'cookie', 'chocolate', 'candy', 'candies', 'sweets', 'dessert', 'cake', 'pastry', 'pastries',
  'croissant', 'donut', 'doughnut', 'muffin', 'brownie', 'waffle', 'wafer', 'ice cream', 'soda', 'cola',
  'pepsi', 'coke', 'energy drink', 'chips', 'crisps', 'fries', 'fried', 'nugget', 'burger', 'pizza',
  'hot dog', 'sausage', 'salami', 'bacon', 'pepperoni', 'mortadella', 'nutella', 'syrup', 'licorice',
  'marshmallow', 'jelly', 'gummy',
  'بسكويت', 'شوكولا', 'حلويات', 'حلوى', 'كيك', 'كعك', 'معجنات', 'كرواسون', 'دونات', 'بوظة', 'آيس كريم',
  'غازي', 'بيبسي', 'كولا', 'شيبس', 'مقلي', 'مقلية', 'برغر', 'بيتزا', 'نقانق', 'سجق', 'مرتديلا', 'ناجتس',
  'كنافة', 'بقلاوة', 'نوتيلا',
];
const WHOLE = [
  'rice', 'basmati', 'oat', 'potato', 'chicken', 'breast', 'egg', 'beef', 'steak', 'lamb', 'veal', 'fish',
  'tuna', 'salmon', 'sardine', 'shrimp', 'lentil', 'chickpea', 'bean', 'pea', 'quinoa', 'bulgur', 'freekeh',
  'fruit', 'apple', 'banana', 'orange', 'grape', 'berry', 'berries', 'mango', 'kiwi', 'pear', 'peach',
  'apricot', 'plum', 'melon', 'pomegranate', 'pineapple', 'date', 'fig', 'raisin', 'milk', 'yogurt',
  'yoghurt', 'labneh', 'labne', 'laban', 'cheese', 'cottage', 'vegetable', 'salad', 'tomato', 'cucumber',
  'lettuce', 'spinach', 'broccoli', 'carrot', 'onion', 'pepper', 'zucchini', 'eggplant', 'cabbage',
  'cauliflower', 'mushroom', 'olive', 'avocado', 'almond', 'walnut', 'peanut', 'cashew', 'pistachio',
  'hazelnut', 'nut', 'seed', 'whey',
  'رز', 'أرز', 'ارز', 'شوفان', 'بطاطا', 'بطاطس', 'دجاج', 'جاج', 'صدر', 'بيض', 'لحم', 'سمك', 'تونة', 'سلمون',
  'عدس', 'حمص', 'فول', 'فاصوليا', 'برغل', 'فريكة', 'فاكهة', 'تفاح', 'موز', 'برتقال', 'عنب', 'فراولة', 'مانجا',
  'تمر', 'تين', 'حليب', 'لبن', 'لبنة', 'جبن', 'جبنة', 'خضار', 'سلطة', 'خيار', 'بندورة', 'طماطم', 'سبانخ',
  'جزر', 'زيتون', 'أفوكادو', 'لوز', 'جوز', 'فستق', 'مكسرات',
];

const latinWord = /^[a-z]/;
const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Latin words from the start of a word ("oat" in oatmeal, not in "goat"); Arabic anywhere in the name.
const pattern = (words: readonly string[]) =>
  new RegExp(words.map((w) => (latinWord.test(w) ? `\\b${escape(w)}` : escape(w))).join('|'), 'i');
const PROCESSED_PATTERN = pattern(PROCESSED);
const WHOLE_PATTERN = pattern(WHOLE);

export function foodKind(name: string | null): FoodKind {
  if (!name) return 'other';
  if (PROCESSED_PATTERN.test(name)) return 'processed';
  return WHOLE_PATTERN.test(name) ? 'whole' : 'other';
}

export type PartStatus = 'ok' | 'warning' | 'missing';

export interface ScorePart {
  status: PartStatus;
  /** What it took off (negative) or added. */
  points: number;
}

export interface CleanScore {
  score: number;
  fats: ScorePart & { satFatG: number | null; satFatLimitG: number; transFatG: number | null; processedTransG: number };
  sodium: ScorePart & { mg: number | null };
  /** `processedG`: the sugar of processed foods, the nearest thing to added sugar. */
  sugar: ScorePart & { g: number | null; processedG: number };
  fiber: ScorePart & { g: number | null };
}

export type CleanZone = 'clean' | 'watch' | 'dirty';

/** The 80/20 rule: a clean bulk keeps at least 80. */
export const CLEAN_SCORE = 80;
const WATCH_SCORE = 65;

export const zoneOf = (score: number): CleanZone => (score >= CLEAN_SCORE ? 'clean' : score >= WATCH_SCORE ? 'watch' : 'dirty');

/** Meat, cheese and yoghurt bring about 0.5–1.2 g of natural trans fat a day: only more costs, gently. */
const NATURAL_TRANS_FREE_G = 1.2;
const NATURAL_TRANS_POINTS_PER_G = 5;
const NATURAL_TRANS_MAX_POINTS = 15;
/** Trans fat from sweets and bakery is the industrial kind: 10 points for every 0.5 g started. */
const PROCESSED_TRANS_MIN_G = 0.1;
const PROCESSED_TRANS_STEP_G = 0.5;
const PROCESSED_TRANS_STEP_POINTS = 10;
/** Saturated fat up to 14% of the day's calories, then 1 point every 2 g. */
const SAT_FAT_SHARE = 0.14;
const SAT_FAT_POINTS_PER_G = 0.5;
/** Lifting and sweating need more: up to 3 g of sodium is fine, from 3.2 g it costs, up to 15 points at 4.5 g. */
const SODIUM_OK_MG = 3000;
const SODIUM_FROM_MG = 3200;
const SODIUM_WORST_MG = 4500;
const SODIUM_MAX_POINTS = 15;
/**
 * Added sugar doesn't come through Health Connect. Two stand-ins, the stricter
 * one counts: the sugar of processed foods over 25 g, and the sugar of
 * everything but whole foods (dates, fruit, milk, rice never count) over 90 g.
 * 1 point per 2 g, at most 15.
 */
const PROCESSED_SUGAR_LIMIT_G = 25;
const SUGAR_LIMIT_G = 90;
const SUGAR_G_PER_POINT = 2;
const SUGAR_MAX_POINTS = 15;
/** Fibre: under 12 g costs up to 5; from 20 g it adds 1, up to 5 at 30 g. */
const FIBER_LOW_G = 12;
const FIBER_MAX_PENALTY = 5;
const FIBER_BONUS_FROM_G = 20;
const FIBER_BONUS_FULL_G = 30;
const FIBER_MAX_BONUS = 5;

const ratio = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)));
const sumOf = (foods: readonly Food[], field: keyof Nutrients) => foods.reduce((s, f) => s + (f[field] ?? 0), 0);

/** The day's clean-eating score, 0–100, from 100 down, with what each part did to it. */
export function cleanScore(foods: readonly Food[]): CleanScore {
  const day = dayNutrients(foods);
  const processed = foods.filter((f) => foodKind(f.name) === 'processed');
  const notWhole = foods.filter((f) => foodKind(f.name) !== 'whole');
  const satFatLimitG = (SAT_FAT_SHARE * day.kcal) / 9;

  const processedTransG = sumOf(processed, 'transFatG');
  const naturalTransG = (day.transFatG ?? 0) - processedTransG;
  const transPoints =
    (processedTransG >= PROCESSED_TRANS_MIN_G
      ? -Math.ceil(processedTransG / PROCESSED_TRANS_STEP_G - 1e-9) * PROCESSED_TRANS_STEP_POINTS
      : 0) -
    Math.min(NATURAL_TRANS_MAX_POINTS, Math.max(0, naturalTransG - NATURAL_TRANS_FREE_G) * NATURAL_TRANS_POINTS_PER_G);
  const satPoints = day.satFatG !== null && day.satFatG > satFatLimitG ? -(day.satFatG - satFatLimitG) * SAT_FAT_POINTS_PER_G : 0;
  const fatsKnown = day.transFatG !== null || day.satFatG !== null;

  // `0 -`: no -0 when nothing is taken off.
  const sodiumPoints = day.sodiumMg === null ? 0 : 0 - ratio(day.sodiumMg, SODIUM_FROM_MG, SODIUM_WORST_MG) * SODIUM_MAX_POINTS;

  const processedSugarG = sumOf(processed, 'sugarG');
  const sugarCost = (g: number, limit: number) => (g > limit ? -Math.min(SUGAR_MAX_POINTS, (g - limit) / SUGAR_G_PER_POINT) : 0);
  const sugarPoints = Math.min(sugarCost(processedSugarG, PROCESSED_SUGAR_LIMIT_G), sugarCost(sumOf(notWhole, 'sugarG'), SUGAR_LIMIT_G));

  const fiberPoints =
    day.fiberG === null
      ? 0
      : day.fiberG < FIBER_LOW_G
        ? -ratio(FIBER_LOW_G - day.fiberG, 0, FIBER_LOW_G) * FIBER_MAX_PENALTY
        : day.fiberG >= FIBER_BONUS_FROM_G
          ? 1 + ratio(day.fiberG, FIBER_BONUS_FROM_G, FIBER_BONUS_FULL_G) * (FIBER_MAX_BONUS - 1)
          : 0;

  const total = 100 + transPoints + satPoints + sodiumPoints + sugarPoints + fiberPoints;
  const status = (known: boolean, points: number, warn = points < 0): PartStatus => (!known ? 'missing' : warn ? 'warning' : 'ok');
  return {
    score: Math.round(Math.min(100, Math.max(0, total))),
    fats: {
      status: status(fatsKnown, transPoints + satPoints),
      points: transPoints + satPoints,
      satFatG: day.satFatG,
      satFatLimitG,
      transFatG: day.transFatG,
      processedTransG,
    },
    sodium: {
      status: status(day.sodiumMg !== null, sodiumPoints, day.sodiumMg !== null && day.sodiumMg > SODIUM_OK_MG),
      points: sodiumPoints,
      mg: day.sodiumMg,
    },
    sugar: { status: status(day.sugarG !== null, sugarPoints), points: sugarPoints, g: day.sugarG, processedG: processedSugarG },
    fiber: { status: status(day.fiberG !== null, fiberPoints), points: fiberPoints, g: day.fiberG },
  };
}

export type FoodFlag = 'processed' | 'trans' | 'sugar' | 'satFat' | 'sodium';

/** Too small to judge: a spice, a splash of milk. */
const MIN_FOOD_KCAL = 20;
/** Protein this dense marks milk, yoghurt, cheese and meat, whose sugar, fat or trans fat is not the empty kind. */
const FOOD_PROTEIN_PER_100_KCAL = 5;
const FOOD_TRANS_G = 0.5;
/** Mostly sugar, with little fibre or protein: soft drinks, sweets. */
const FOOD_SUGAR_SHARE = 0.5;
const FOOD_FIBER_PER_100_KCAL = 1.5;
/** Mostly saturated fat, with little protein: butter, cream, ghee. */
const FOOD_SAT_FAT_SHARE = 0.35;
/** Salt counts against a food only on a salty day, and only for food that isn't whole. */
export const SALTY_DAY_MG = 3500;
const FOOD_SODIUM_PER_KCAL = 3;
const FOOD_SODIUM_MIN_KCAL = 50;

/**
 * Why a food's calories are empty or processed, if they are. Whole foods (rice,
 * oats, potatoes, eggs, meat, fruit, dates, milk) never are, however they were
 * salted or whatever natural fat or sugar they hold. Processed ones always are.
 * Others only when the nutrients leave no doubt.
 */
export function foodFlags(food: Food, daySodiumMg: number | null): FoodFlag[] {
  const kind = foodKind(food.name);
  if (food.kcal < MIN_FOOD_KCAL || kind === 'whole') return [];
  const per100 = (g: number | null) => ((g ?? 0) / food.kcal) * 100;
  const proteinDense = per100(food.proteinG) >= FOOD_PROTEIN_PER_100_KCAL;
  const flags: FoodFlag[] = kind === 'processed' ? ['processed'] : [];
  if ((food.transFatG ?? 0) >= FOOD_TRANS_G && !proteinDense) flags.push('trans');
  if (((food.sugarG ?? 0) * 4) / food.kcal >= FOOD_SUGAR_SHARE && per100(food.fiberG) < FOOD_FIBER_PER_100_KCAL && !proteinDense) {
    flags.push('sugar');
  }
  if (((food.satFatG ?? 0) * 9) / food.kcal >= FOOD_SAT_FAT_SHARE && !proteinDense) flags.push('satFat');
  if (
    (daySodiumMg ?? 0) >= SALTY_DAY_MG &&
    food.kcal >= FOOD_SODIUM_MIN_KCAL &&
    (food.sodiumMg ?? 0) / food.kcal >= FOOD_SODIUM_PER_KCAL
  ) {
    flags.push('sodium');
  }
  return flags;
}

/** Adds foods up into the day; a nutrient no food sent stays unknown. */
export function dayNutrients(foods: readonly Nutrients[]): Nutrients {
  const sum = (field: Exclude<keyof Nutrients, 'kcal'>) => {
    const known = foods.map((f) => f[field]).filter((v): v is number => v !== null);
    return known.length === 0 ? null : known.reduce((s, v) => s + v, 0);
  };
  return {
    kcal: foods.reduce((s, f) => s + f.kcal, 0),
    proteinG: sum('proteinG'),
    satFatG: sum('satFatG'),
    transFatG: sum('transFatG'),
    sugarG: sum('sugarG'),
    fiberG: sum('fiberG'),
    sodiumMg: sum('sodiumMg'),
  };
}
