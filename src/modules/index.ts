import type { AppModule } from '@/core/modules/types';

import { gymModule } from './gym';
import { healthModule } from './health';
import { patternsModule } from './patterns';

/**
 * Every feature module in the app. To add one (tasks, time, projects…),
 * create its folder and add it here. Never remove a module that has
 * shipped migrations: its tables stay in the database.
 */
export const modules: readonly AppModule[] = [healthModule, gymModule, patternsModule];
