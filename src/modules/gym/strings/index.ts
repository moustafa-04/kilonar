import { pick, type SameTexts } from '@/core/i18n/language';

import { ar } from './ar';
import { en } from './en';

/** The gym's texts, in the app's language. */
export const gymText = pick<SameTexts<typeof ar>>({ ar, en });
