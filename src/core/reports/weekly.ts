import { addDays, type IsoDate, startOfWeek, toIsoDate, type Weekday } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatDayLong } from '@/core/i18n/format';
import { coreText } from '@/core/i18n/strings';
import { getActiveModules } from '@/core/modules/active-modules';
import type { ReminderDef } from '@/core/notifications/schedule';
import { coreSettings, isShown } from '@/core/settings/core-settings';
import { sectionPath } from '@/core/today/sections';

import type { WeeklyItem } from './types';

const REVIEW_HOUR = 20;

export interface WeeklyReview {
  from: IsoDate;
  to: IsoDate;
  items: Omit<WeeklyItem, 'order'>[];
}

/** A week is reviewed on the first day of the next one. The latest review day on or before `date`: its week is complete. */
export const lastReviewDay = (date: IsoDate, weekStartDay: Weekday): IsoDate => startOfWeek(date, weekStartDay);

/** While the app's first week isn't over: the day it will be reviewed. Null after that. */
export function firstReviewDay(setupDoneAt: string | null, date: IsoDate, weekStartDay: Weekday): IsoDate | null {
  if (setupDoneAt === null) return null;
  const last = lastReviewDay(date, weekStartDay);
  return toIsoDate(new Date(setupDoneAt)) >= last ? addDays(last, 7) : null;
}

/**
 * The review day whose week is (nearly) over: today on a week's first day,
 * tomorrow on its last. Any earlier, the numbers would be days old by then.
 */
export function upcomingReviewDay(date: IsoDate, weekStartDay: Weekday): IsoDate | null {
  const next = startOfWeek(addDays(date, 1), weekStartDay);
  return next >= date ? next : null;
}

/** The 7 days before `reviewDay`, from every module that has something to say. */
export async function loadWeeklyReview(db: Db, reviewDay: IsoDate): Promise<WeeklyReview> {
  const from = addDays(reviewDay, -7);
  const to = addDays(reviewDay, -1);
  const { features } = await coreSettings.load(db);
  const lists = await Promise.all(
    getActiveModules()
      .filter((m) => isShown(m, features))
      .map((m) => m.weeklyReview?.(db, from, to) ?? []),
  );
  const items = lists
    .flat()
    .sort((a, b) => a.order - b.order)
    .map(({ order: _order, ...item }) => item);
  return { from, to, items };
}

export const reviewBody = (review: WeeklyReview) =>
  review.items
    .filter((i) => !i.quiet)
    .map((i) => `${i.label}: ${i.value}`)
    .join('\n');

/**
 * The weekly notification. It can't compute anything when it fires, so it
 * carries numbers only when the app was opened that day or the day before;
 * otherwise it just points to the review.
 */
export async function weeklyReviewReminder(db: Db, date: IsoDate): Promise<ReminderDef> {
  const t = coreText.weeklyReview;
  const { setupDoneAt, weekStartDay } = await coreSettings.load(db);
  const reviewDay = upcomingReviewDay(date, weekStartDay);
  // Set up on the first day of a week: that evening there's no week behind it yet.
  const first = firstReviewDay(setupDoneAt, date, weekStartDay);
  const early = reviewDay !== null && first !== null && reviewDay < first;
  const review = reviewDay && !early ? await loadWeeklyReview(db, reviewDay) : null;
  return {
    id: 'core.weeklyReview',
    label: t.title,
    title: t.title,
    body: t.plainBody,
    // On the first day of the week.
    schedule: { kind: 'weekly' },
    hour: REVIEW_HOUR,
    minute: 0,
    route: sectionPath('home.week'),
    ...(reviewDay && review && review.items.length > 0 ? { fresh: { body: reviewBody(review), until: reviewDay } } : {}),
    ...(early ? { fresh: { body: t.first(formatDayLong(first)), until: reviewDay } } : {}),
  };
}
