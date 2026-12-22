import { pick, region, type SameTexts } from '../language';

import { ar } from './ar';
import { en } from './en';

/** Where January is كانون الثاني rather than يناير. */
const LEVANT = new Set(['LB', 'SY', 'JO', 'PS', 'IQ']);

const texts = pick<SameTexts<typeof ar>>({ ar, en });

/** The app's own texts, in its language. */
export const coreText: SameTexts<typeof ar> = region !== null && LEVANT.has(region) ? { ...texts, months: texts.monthsLevant } : texts;
