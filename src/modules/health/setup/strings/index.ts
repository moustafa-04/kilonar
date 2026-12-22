import { pick, type SameTexts } from '@/core/i18n/language';

import { ar } from './ar';
import { en } from './en';

/** The setup's texts, in the app's language. */
export const setupText = pick<SameTexts<typeof ar>>({ ar, en });
