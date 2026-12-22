import { reloadAppAsync } from 'expo';
import { getCalendars, getLocales } from 'expo-localization';
import Storage from 'expo-sqlite/kv-store';
import { I18nManager } from 'react-native';

import type { Weekday } from '@/core/dates';

export const LANGUAGES = ['ar', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each language in its own name, so it can be found from the other one. */
export const LANGUAGE_NAMES: Record<Language, string> = { ar: 'العربية', en: 'English' };

const KEY = 'language';

function chosen(): Language | null {
  try {
    const value = Storage.getItemSync(KEY);
    return value === 'ar' || value === 'en' ? value : null;
  } catch {
    return null;
  }
}

interface Phone {
  language: Language;
  region: string | null;
  timeZone: string | null;
  weekStart: Weekday | null;
}

function phone(): Phone {
  try {
    const locale = getLocales()[0];
    const calendar = getCalendars()[0];
    // Android counts from 1 = Sunday; ours is 0 = Sunday.
    const first = calendar?.firstWeekday ?? null;
    return {
      language: locale?.languageCode === 'ar' ? 'ar' : 'en',
      region: locale?.regionCode ?? null,
      timeZone: calendar?.timeZone ?? null,
      weekStart: first === null ? null : (((first - 1) % 7) as Weekday),
    };
  } catch {
    return { language: 'en', region: null, timeZone: null, weekStart: null };
  }
}

const locale = phone();

/** The app's language: the one picked in the app, else the phone's. Fixed until the app reloads. */
export const language: Language = chosen() ?? locale.language;
export const isRtl = language === 'ar';
/** The phone's country ("LB"), for the month names people use there. */
export const region = locale.region;
/** Where the phone's clock is set ("Asia/Beirut"). */
export const timeZone = locale.timeZone;
/** The day weeks start on in the phone's calendar; null if it doesn't say. */
export const phoneWeekStart = locale.weekStart;

/** The same texts in another language: every key, with the same shape and the same parameters. */
export type SameTexts<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => SameTexts<R>
    : { readonly [K in keyof T]: SameTexts<T[K]> };

export function pick<T>(texts: Record<Language, T>): T {
  return texts[language];
}

/** Turns the native side (page headers, system layout) around with the texts; it takes effect at the next start. */
function setDirection(rtl: boolean): void {
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
}
// A phone in Persian or Hebrew gets the app in English, but would still lay it out from the right.
if (I18nManager.isRTL !== isRtl) setDirection(isRtl);

/** Saves the choice and restarts the app's screens in it. */
export async function setLanguage(next: Language): Promise<void> {
  if (next === language) return;
  await Storage.setItem(KEY, next);
  setDirection(next === 'ar');
  await reloadAppAsync('language');
}
