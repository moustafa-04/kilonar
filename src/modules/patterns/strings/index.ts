import { pick, type SameTexts } from '@/core/i18n/language';

import { ar } from './ar';
import { en } from './en';

/** The pattern detector's texts, in the app's language. */
export const patternText = pick<SameTexts<typeof ar>>({ ar, en });
