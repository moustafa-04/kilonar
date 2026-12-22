import { addDays, type IsoDate } from '@/core/dates';

import type { DigestionDay, DigestionTag, TrialVerdict } from '../types';

import { foodKey } from './food-pareto';
import { DIGESTION_RULES, type DigestionRules } from './rules';

export { DIGESTION_RULES, type DigestionRules } from './rules';


const mean = (values: readonly number[]) => values.reduce((s, v) => s + v, 0) / values.length;

/** Scored days (with a bloat number) in the window up to `to`. */
function scoredIn(days: readonly DigestionDay[], to: IsoDate, rules: DigestionRules): (DigestionDay & { bloat: number })[] {
  const from = addDays(to, -rules.windowDays + 1);
  return days.filter((d): d is DigestionDay & { bloat: number } => d.bloat !== null && d.date >= from && d.date <= to);
}

export interface TagEffect {
  tag: DigestionTag;
  /** Mean bloat on the days it was ticked, and on the other days. */
  withAvg: number;
  withoutAvg: number;
  withDays: number;
  withoutDays: number;
  /** With − without: positive is more bloating. */
  diff: number;
}

export interface TagEffects {
  /** Days with a bloat score in the window. */
  scoredDays: number;
  /** 14 scored days or more: before that, nothing is shown. */
  ready: boolean;
  /** Biggest difference first; tags with fewer than 3 days on either side are left out. */
  effects: TagEffect[];
}

/**
 * Each ticked kind of food against the belly: mean bloat on the days it was
 * ticked against the days it wasn't, ranked by the difference. Nothing before
 * 14 scored days: fewer would only mislead.
 */
export function tagEffects(days: readonly DigestionDay[], to: IsoDate, rules: DigestionRules = DIGESTION_RULES): TagEffects {
  const scored = scoredIn(days, to, rules);
  if (scored.length < rules.readyDays) return { scoredDays: scored.length, ready: false, effects: [] };
  const tags = new Set(scored.flatMap((d) => d.tags));
  const effects: TagEffect[] = [];
  for (const tag of tags) {
    const withScores = scored.filter((d) => d.tags.includes(tag)).map((d) => d.bloat);
    const withoutScores = scored.filter((d) => !d.tags.includes(tag)).map((d) => d.bloat);
    if (withScores.length < rules.minDays || withoutScores.length < rules.minDays) continue;
    const withAvg = mean(withScores);
    const withoutAvg = mean(withoutScores);
    effects.push({ tag, withAvg, withoutAvg, withDays: withScores.length, withoutDays: withoutScores.length, diff: withAvg - withoutAvg });
  }
  effects.sort((a, b) => b.diff - a.diff || b.withDays - a.withDays);
  return { scoredDays: scored.length, ready: true, effects };
}

export interface FoodLink {
  name: string;
  withAvg: number;
  withoutAvg: number;
  withDays: number;
  gap: number;
}

/**
 * Foods logged in the food app that go with a worse belly. A food counts for
 * the day it was eaten and the next one (gas takes a while), and only days
 * with food logged (that day or the day before) take part, so a day without a
 * log never counts as "not eaten". Only from 14 scored days, with 3 days on
 * each side and a gap of half a point or more. A link, not a proof.
 */
export function foodLinks(
  days: readonly DigestionDay[],
  foodsByDate: ReadonlyMap<IsoDate, readonly string[]>,
  to: IsoDate,
  rules: DigestionRules = DIGESTION_RULES,
): FoodLink[] {
  const scored = scoredIn(days, to, rules);
  if (scored.length < rules.readyDays) return [];

  const names = new Map<string, string>();
  const keysOn = (date: IsoDate): Set<string> | null => {
    const foods = foodsByDate.get(date);
    if (!foods || foods.length === 0) return null;
    const keys = new Set<string>();
    for (const name of foods) {
      const key = foodKey(name);
      if (key === '') continue;
      keys.add(key);
      if (!names.has(key)) names.set(key, name.trim());
    }
    return keys;
  };
  const exposures = scored.flatMap((d) => {
    const today = keysOn(d.date);
    const before = keysOn(addDays(d.date, -1));
    if (today === null && before === null) return [];
    return [{ bloat: d.bloat, foods: new Set([...(today ?? []), ...(before ?? [])]) }];
  });

  const links: FoodLink[] = [];
  for (const key of new Set(exposures.flatMap((e) => [...e.foods]))) {
    const withScores = exposures.filter((e) => e.foods.has(key)).map((e) => e.bloat);
    const withoutScores = exposures.filter((e) => !e.foods.has(key)).map((e) => e.bloat);
    if (withScores.length < rules.minDays || withoutScores.length < rules.minDays) continue;
    const withAvg = mean(withScores);
    const withoutAvg = mean(withoutScores);
    if (withAvg - withoutAvg < rules.minGap) continue;
    links.push({ name: names.get(key) ?? key, withAvg, withoutAvg, withDays: withScores.length, gap: withAvg - withoutAvg });
  }
  links.sort((a, b) => b.gap - a.gap || b.withDays - a.withDays);
  return links.slice(0, rules.top);
}

export interface SupplementTrial {
  name: string;
  /** The first day it was taken. */
  since: IsoDate;
  /** Scored days before that day, and from it on. */
  beforeDays: number;
  afterDays: number;
  beforeAvg: number | null;
  afterAvg: number | null;
  /** Before − after: positive is less bloating. */
  drop: number | null;
  verdict: TrialVerdict;
}

/**
 * Does a supplement help? Mean bloat before the first day it was taken against
 * from that day on (in the analysis window). A verdict once there are 14
 * scored days in all and 5 on each side.
 */
export function supplementTrial(
  days: readonly DigestionDay[],
  to: IsoDate,
  name: string,
  rules: DigestionRules = DIGESTION_RULES,
): SupplementTrial | null {
  const first = days.find((d) => d.date <= to && (d.supplements[name] ?? 0) > 0);
  if (!first) return null;
  const scored = scoredIn(days, to, rules);
  const before = scored.filter((d) => d.date < first.date).map((d) => d.bloat);
  const after = scored.filter((d) => d.date >= first.date).map((d) => d.bloat);
  const beforeAvg = before.length > 0 ? mean(before) : null;
  const afterAvg = after.length > 0 ? mean(after) : null;
  const ready = scored.length >= rules.readyDays && before.length >= rules.trialDays && after.length >= rules.trialDays;
  const drop = ready && beforeAvg !== null && afterAvg !== null ? beforeAvg - afterAvg : null;
  const verdict: TrialVerdict =
    drop === null ? 'waiting' : drop >= rules.trialGap ? 'helps' : drop <= -rules.trialGap ? 'worse' : 'noClear';
  return { name, since: first.date, beforeDays: before.length, afterDays: after.length, beforeAvg, afterAvg, drop, verdict };
}

/** Every supplement ever taken, each against the days before it; the most recently started first. */
export function supplementTrials(days: readonly DigestionDay[], to: IsoDate, rules: DigestionRules = DIGESTION_RULES): SupplementTrial[] {
  const names = new Set(days.filter((d) => d.date <= to).flatMap((d) => Object.keys(d.supplements)));
  return [...names]
    .flatMap((name) => supplementTrial(days, to, name, rules) ?? [])
    .sort((a, b) => (a.since > b.since ? -1 : 1));
}
