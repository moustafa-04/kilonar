import { pick, type SameTexts } from '@/core/i18n/language';

import { ar } from './ar';
import { en } from './en';

/** The health module's texts, in the app's language. */
export const healthText = pick<SameTexts<typeof ar>>({ ar, en });
