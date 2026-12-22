import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatDays, formatDecimal, formatInteger, formatNumber, listText } from '@/core/i18n/format';
import type { BriefItem, BriefSource } from '@/core/modules/types';
import { loadFeatures } from '@/core/settings/core-settings';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';

import { loadDailyTarget } from './daily-target-overview';
import { loadFluctuation } from './fluctuation-overview';
import { type LimitCheck, loadProgramForecast, type ProgramForecast } from './forecast-overview';
import { loadHydration } from './hydration-overview';
import { excludedTodayText, formatWorth, guardBasis } from './limit-guard-text';
import { litres } from './logic/hydration';
import { clock } from './logic/prayer-times';
import { LIMIT_RULES } from './logic/limit-guard';
import { PHASE_BRIEF_DAYS } from './logic/phase-plan';
import { carbRange } from './logic/pre-gym';
import { sentinel, SENTINEL } from './logic/sentinel';
import { loadPhasePlan } from './phase-plan-overview';
import { stepName } from './phase-plan-text';
import { loadPlanMode } from './plan-mode-overview';
import { loadMuscleGuard } from './muscle-guard-overview';
import { MUSCLE_GUARD } from './logic/muscle-guard';
import { loadPreGym } from './pre-gym-overview';
import { loadRamadan, nowOn } from './ramadan-overview';
import { healthText } from './strings';
import {
  ACTIVITY_DAY,
  CREATINE_TRIALS,
  DAILY_LOG,
  MEASUREMENTS,
  PLANNED_PHASES,
  PROGRAMS,
  UNRELIABLE_DAYS,
  WEEKLY_CHECKINS,
} from './tables';

const t = healthText.brief;

/** Confirmed first, then too little data to tell, then the gentle heads-up; the body-fat limit before the goal weight. */
const STATUS_RANK: Partial<Record<LimitCheck['status'], number>> = { confirmed: 3, insufficient: 2, near: 1 };

/**
 * The body-fat limit or the goal weight, judged on clean numbers: the call to
 * move on only after 5 days in a row, a heads-up before that, and what it
 * stands on (with today's readings left out, and why) on the second line.
 */
function limitItem(forecast: ProgramForecast, date: IsoDate): BriefItem | null {
  const { guard, fat, weight, program } = forecast;
  const candidates = [
    { what: 'fat' as const, check: guard.fat },
    { what: 'goal' as const, check: guard.goal },
  ].filter((c): c is { what: 'fat' | 'goal'; check: LimitCheck } => c.check !== null && STATUS_RANK[c.check.status] !== undefined);
  const top = candidates.sort((a, b) => (STATUS_RANK[b.check.status] ?? 0) - (STATUS_RANK[a.check.status] ?? 0))[0];
  if (!top) return null;

  const l = t.limit;
  const { status, streakDays } = top.check;
  const arrival = top.what === 'fat' ? fat?.limit?.arrival : weight.goal?.current;
  const left = arrival?.kind === 'on' ? formatDays(Math.max(1, daysBetween(date, arrival.date))) : null;
  const persist = LIMIT_RULES.persistDays;
  let text: string;
  if (top.what === 'fat') {
    const worth = formatWorth(guard.waist?.recentWorth ?? 0);
    text =
      status === 'confirmed'
        ? l.fatConfirmed(program.type === 'bulk', persist)
        : status === 'insufficient'
          ? l.fatUnsure(worth, LIMIT_RULES.cleanWaists, LIMIT_RULES.cleanWindowDays)
          : streakDays > 0 || left === null
            ? l.fatAt(formatDays(Math.max(1, streakDays)), persist)
            : l.fatNear(left);
  } else {
    text =
      status === 'confirmed'
        ? l.goalConfirmed(persist)
        : status === 'insufficient'
          ? l.goalUnsure
          : streakDays > 0 || left === null
            ? l.goalAt(formatDays(Math.max(1, streakDays)))
            : l.goalNear(left);
  }
  // The plan has the next phase later: whether to bring it forward stays their choice.
  if (top.what === 'fat' && status === 'confirmed' && forecast.advance) {
    text = healthText.phasePlan.advanceBrief(forecast.advance.name);
  }
  const excluded = excludedTodayText(guard, date);
  const confirmed = status === 'confirmed';
  return {
    id: 'health.forecast',
    priority: confirmed ? 65 : status === 'insufficient' ? 45 : 40,
    tone: !confirmed ? 'neutral' : top.what === 'fat' && program.type === 'bulk' ? 'warning' : 'success',
    icon: confirmed ? 'flag-checkered' : 'flag-outline',
    text,
    detail: listText([guardBasis(guard, top.what === 'fat'), excluded]),
    section: 'body.plan',
  };
}

async function loadItems(db: Db, date: IsoDate): Promise<BriefItem[]> {
  const [target, fluctuation, forecast, water, preGym, nights, plan, ramadan, mode, guard, features] = await Promise.all([
    loadDailyTarget(db, date),
    loadFluctuation(db, date),
    loadProgramForecast(db, date),
    loadHydration(db, date),
    loadPreGym(db, date),
    db.all<{ date: string; resting_hr: number | null; sleep_min: number | null }>(
      `SELECT date, resting_hr, sleep_min FROM ${ACTIVITY_DAY} WHERE date >= ? AND date <= ?`,
      [addDays(date, -(SENTINEL.baselineDays + 2)), date],
    ),
    loadPhasePlan(db, date),
    loadRamadan(db, nowOn(date)),
    loadPlanMode(db, date),
    loadMuscleGuard(db, date),
    loadFeatures(db),
  ]);
  const items: BriefItem[] = [];

  // Travelling: two targets instead of a calorie number.
  if (mode.travel) {
    items.push({
      id: 'health.target',
      priority: 100,
      tone: 'neutral',
      icon: 'airplane',
      text: healthText.travel.brief(formatInteger(mode.travel.proteinTargetG), formatInteger(mode.travel.stepsTarget)),
      section: 'food.day',
    });
  } else if (target.balance) {
    const left = target.balance.targetKcal - (target.eatenKcal ?? 0);
    items.push({
      id: 'health.target',
      priority: 100,
      tone: 'neutral',
      icon: 'food-apple-outline',
      text: t.target(formatInteger(target.balance.targetKcal), target.eatenKcal === null ? null : formatInteger(Math.max(0, left))),
      section: 'food.day',
    });
  }

  // Ramadan: tonight's times right under the day's number.
  const r = ramadan?.status;
  if (r?.kind === 'on') {
    const suhoor = r.night.meals.find((m) => m.kind === 'suhoor');
    const ml = r.night.water.reduce((sum, w) => sum + (w.ml ?? 0), 0);
    items.push({
      id: 'health.ramadan',
      priority: 99,
      tone: 'neutral',
      icon: 'moon-waning-crescent',
      text: healthText.ramadan.brief(r.night.dayNumber, clock(r.night.maghribMin), suhoor ? clock(r.night.fajrMin) : null, ml > 0 ? formatDecimal(litres(ml), 1, 1) : null),
      section: 'food.day',
    });
  } else if (r?.kind === 'noCity') {
    items.push({ id: 'health.ramadan', priority: 98, tone: 'neutral', icon: 'map-marker-outline', text: healthText.ramadan.pickCity, section: 'food.day' });
  } else if (r?.kind === 'eve') {
    items.push({ id: 'health.ramadan', priority: 99, tone: 'neutral', icon: 'moon-waning-crescent', text: healthText.ramadan.briefEve(clock(r.fajrMin)), section: 'food.day' });
  } else if (r?.kind === 'before' && r.daysUntil <= 3) {
    items.push({ id: 'health.ramadan', priority: 30, tone: 'neutral', icon: 'moon-waning-crescent', text: healthText.ramadan.briefBefore(formatDays(r.daysUntil)), section: 'food.day' });
  }

  const s = sentinel(
    nights.map((n) => ({ date: n.date, restingHr: n.resting_hr, sleepMin: n.sleep_min })),
    date,
  );
  if (s.ok && s.level !== 'calm') {
    const bpm = formatNumber(Math.max(0, s.today.rhrDelta ?? 0));
    const say = features.includes('gym')
      ? { alarm: t.sentinelAlarm, strained: t.sentinelStrained, sleep: t.sentinelSleep }
      : t.sentinelNoGym;
    items.push({
      id: 'health.sentinel',
      priority: s.level === 'alarm' ? 95 : 70,
      tone: s.level === 'alarm' ? 'danger' : 'warning',
      icon: 'heart-pulse',
      text: s.level === 'alarm' ? say.alarm(bpm) : s.cause === 'sleep' ? say.sleep : say.strained(bpm),
      section: 'body.recovery',
    });
  }

  if (fluctuation.sodiumRise) {
    items.push({
      id: 'health.fluctuation',
      priority: 80,
      tone: 'warning',
      icon: 'shaker-outline',
      text: t.sodiumRise(formatDecimal(fluctuation.sodiumRise.riseKg, 1, 1)),
      section: 'body.weight',
    });
  } else if (fluctuation.episode) {
    items.push({
      id: 'health.fluctuation',
      priority: 78,
      tone: 'warning',
      icon: 'scale-bathroom',
      text: t.episode(fluctuation.episode.direction === 'up', formatDecimal(fluctuation.episode.lastKg, 1, 1)),
      section: 'body.weight',
    });
  }

  if (target.sodium?.high) {
    items.push({ id: 'health.sodium', priority: 60, tone: 'warning', icon: 'shaker-outline', text: t.sodiumToday(formatInteger(target.sodium.mg)), section: 'food.day' });
  }

  const b = preGym.briefing;
  if (preGym.trainingDay && !preGym.done && b.phase === 'window' && b.badge !== 'go') {
    const [low, high] = carbRange(b.addCarbsG);
    items.push({
      id: 'health.preGym',
      priority: b.badge === 'empty' ? 85 : 75,
      tone: b.badge === 'empty' ? 'danger' : 'warning',
      icon: 'lightning-bolt',
      text: b.addCarbsG >= 5 ? t.preGymCarbs(low, high, b.addSodiumMg > 0) : t.preGymSalt,
      section: 'gym.workout',
    });
  }

  // Their own plan: the day a phase starts, and the week before.
  const started = plan.current?.step && plan.current.program.startDate === date ? plan.current.program.name : null;
  if (started !== null) {
    // Travelling counts no calories: just the name.
    const kcal = target.balance && !mode.travel ? formatInteger(target.balance.targetKcal) : null;
    items.push({ id: 'health.phasePlan', priority: 90, tone: 'neutral', icon: 'calendar-check', text: healthText.phasePlan.briefToday(started, kcal), section: 'body.plan' });
  } else if (plan.next && plan.next.startsIn > 0 && plan.next.startsIn <= PHASE_BRIEF_DAYS) {
    items.push({
      id: 'health.phasePlan',
      priority: 35,
      tone: 'neutral',
      icon: 'calendar-clock',
      text: healthText.phasePlan.briefSoon(stepName(plan.next.step), formatDays(plan.next.startsIn)),
      section: 'body.plan',
    });
  }

  // A cut taking muscle: the tracked lifts down more than 5% (8%: add calories) from what they were before it.
  if (guard && (guard.level === 'warn' || guard.level === 'strong')) {
    const [low, high] = MUSCLE_GUARD.raiseKcal;
    const strong = guard.level === 'strong';
    items.push({
      id: 'health.muscleGuard',
      priority: strong ? 88 : 72,
      tone: strong ? 'danger' : 'warning',
      icon: 'arm-flex',
      text: healthText.muscleGuard.brief(strong, formatDecimal(Math.abs(guard.pct ?? 0), 0, 1), formatInteger(low), formatInteger(high)),
      section: 'gym.strength',
    });
  }

  const limit = forecast ? limitItem(forecast, date) : null;
  if (limit) items.push(limit);

  if (water) {
    items.push({ id: 'health.water', priority: 20, tone: 'neutral', icon: 'water-outline', text: t.water(formatDecimal(litres(water.hydration.totalMl), 1, 1)), section: 'food.day' });
  }
  return items;
}

export const healthBrief: BriefSource = {
  tables: [DAILY_LOG, ACTIVITY_DAY, WEEKLY_CHECKINS, MEASUREMENTS, PROGRAMS, PLANNED_PHASES, CREATINE_TRIALS, UNRELIABLE_DAYS, SETTINGS_TABLE],
  load: loadItems,
};
