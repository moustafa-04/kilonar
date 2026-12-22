import type { SameTexts } from '@/core/i18n/language';

import type { ar, Change, Lag, Named } from './ar';

const are = (m: Named) => (m.agreement === 'plural' ? 'are' : 'is');
const they = (m: Named) => (m.agreement === 'plural' ? 'they are' : 'it is');
const by = (c: Change) => `${c.amount} ${c.word}`;
/** "Fridays, Saturdays and Sundays". */
const onDays = (days: readonly string[]) => days.map((day, i) => `${i === 0 ? '' : i === days.length - 1 ? ' and ' : ', '}${day}s`).join('');
const LAG = ['on the same day', 'the next day', 'two days later'] as const;
const usually = (b: Named, lag: Lag, c: Change) => `your ${b.label} ${are(b)} usually ${by(c)} ${LAG[lag]}`;

/** English text of the pattern detector. */
export const en: SameTexts<typeof ar> = {
  title: 'Discoveries',
  subtitle: 'Patterns the app finds in your data',
  todayTitle: 'This week’s discovery',
  runNow: 'Search now',
  running: 'Searching your data…',
  lastRun: (when, tests, seconds) => `Last search: ${when}, ${tests} tests in ${seconds} s`,
  never: 'No search yet. The app searches every week by itself, and you can start one now.',
  noFindings:
    'The app checked every relationship it can between your numbers and found no pattern strong enough yet. The rules are strict on purpose, so that chance doesn’t pass for a discovery: a pattern has to repeat in both the first and the second half of your data, and survive a correction for how many were tested. The more days of sleep, steps, weight and calories there are, the better the odds.',
  tooEarly: (days) =>
    `Every week the app looks for patterns that repeat in your days, like what your sleep or steps do to your weight and training. It can start once there are at least ${days} to compare.`,
  noNew: 'No new discoveries this week. The earlier ones still hold.',
  thisWeek: 'New this week',
  all: 'All current discoveries',
  open: 'All discoveries',
  areas: {
    all: 'All',
    body: 'Body',
    nutrition: 'Food',
    sleep: 'Sleep',
    activity: 'Activity',
    training: 'Training',
    calendar: 'Calendar',
  },
  status: {
    new: 'New',
    stronger: 'Stronger than before',
    weaker: 'Weaker than before',
    repeat: 'Seen before',
  },
  votes: {
    useful: '👍 Useful',
    known: '🤷 Knew it',
    wrong: '👎 Wrong',
  },
  details: 'Details',
  hideDetails: 'Hide details',
  notification: {
    title: 'New discoveries about you',
    body: (n) => (n === 1 ? 'A new pattern turned up in your data this week' : `${n} new patterns turned up in your data this week`),
  },
  report: {
    searches: 'Searches',
    newFindings: 'New discoveries',
    current: 'Current discoveries',
    strongest: 'Strongest discoveries',
  },
  carbs: {
    title: 'Carbs and performance',
    when: (lag) => (lag === 1 ? 'the day before' : 'on the training day itself'),
    up: (pct, grams, when) => `Your training performance is ${pct}% higher when you eat more than ${grams} g of carbs ${when}.`,
    down: (pct, grams, when) => `Your training performance is ${pct}% lower when you eat more than ${grams} g of carbs ${when}.`,
    flat: (grams, when) => `Your training performance doesn’t clearly change between days with more than ${grams} g of carbs ${when} and days with less.`,
    volume: (higher, pct) => `Training volume is ${pct}% ${higher ? 'higher' : 'lower'}.`,
    basis: (sessions, confidence) => `Performance is your average estimated 1RM, from ${sessions} sessions, ${confidence}`,
    confidence: { clear: 'a clear pattern', possible: 'an early sign', chance: 'could be chance' },
    notEnough: (have) =>
      `Linking carbs to your performance takes at least 12 workouts that can be compared with earlier ones, with carbs logged the day before or the same day (${have} so far).`,
  },
  disclaimer: 'These are patterns that repeat in your data, not necessarily cause and effect.',
  basis: (days) => `Based on ${days}`,
  detail: {
    period: (from, to) => `Period: ${from} – ${to}`,
    stats: (q, effect) => `Odds of chance after correcting for many tests (q): ${q}, effect size: ${effect}`,
    groups: 'Averages',
    relative: 'Values are against your average over the 28 days before each day.',
  },
  sentence: {
    relationship: (a, b, lag, c, high, low) =>
      `When your ${a.label} ${are(a)} ${high} than usual, ${usually(b, lag, c)}, compared with days when ${they(a)} ${low}.`,
    cut: (a, b, lag, c, below, above) =>
      `When your ${a.label} ${are(a)} ${below}, ${usually(b, lag, c)}, compared with days when ${they(a)} ${above}.`,
    cutWhen: (below, above, b, lag, c) => `When ${below}, ${usually(b, lag, c)}, compared with days when ${above}.`,
    kinds: (low, high, b, lag, c) => `On ${low}, ${usually(b, lag, c)}, compared with ${high}.`,
    streak: (a, b, lag, c, below) => `After two or more days in a row with your ${a.label} ${below}, ${usually(b, lag, c)}, compared with ordinary days.`,
    weekday: (b, days, c) =>
      `On ${onDays(days)}, your ${b.label} ${are(b)} usually ${by(c)} than on the other days of the week.`,
    changePoint: (b, date, c, pct, from, to, event) =>
      `Since about ${date}, your ${b.label} ${b.agreement === 'plural' ? 'have' : 'has'} been ${by(c)}${pct === null ? '' : ` (${pct}%)`}: from ${from} to ${to} on average${event === null ? '' : `, around the same time as ${event.name} on ${event.date}`}.`,
    prContext: (a, dayBefore, c) =>
      `${dayBefore ? 'The day before a personal record' : 'On the day of a personal record'}, your ${a.label} ${are(a)} usually ${by(c)}, compared with other training days.`,
  },
  barOf: (label, word) => `${word.charAt(0).toUpperCase()}${word.slice(1)} ${label}`,
  words: {
    higher: 'higher',
    lower: 'lower',
    longer: 'longer',
    shorter: 'shorter',
    later: 'later',
    earlier: 'earlier',
    more: 'more',
    fewer: 'fewer',
  },
  groupLabels: {
    before: 'Before',
    after: 'After',
    normal: 'Ordinary days',
    pr: 'Personal records',
    normalDay: 'Ordinary day',
    streak: 'In a row',
  },
  orMore: (value) => `${value} or more`,
  lessThan: (value) => `under ${value}`,
};
