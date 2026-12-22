import type { AppModule } from '@/core/modules/types';

import { DiscoveryCard } from './cards/discovery-card';
import { patternMigrations } from './migrations';
import { patternsMonthlyReport } from './monthly-report';
import { searchIfDue } from './schedule';
import { patternText } from './strings';
import { PATTERN_FEEDBACK, PATTERN_FINDINGS, PATTERN_RUNS } from './tables';

/** Finds statistically solid patterns across every module's daily metrics. */
export const patternsModule: AppModule = {
  id: 'patterns',
  title: patternText.title,
  migrations: patternMigrations,
  backupTables: [PATTERN_RUNS, PATTERN_FINDINGS, PATTERN_FEEDBACK],
  // Registered after health and gym, so it searches their freshly synced data.
  onForeground: (db) => searchIfDue(db),
  monthlyReport: patternsMonthlyReport,
  cards: [{ id: 'patterns.discovery', section: 'home.discoveries', order: 10, Component: DiscoveryCard }],
  settingsLinks: [
    {
      id: 'patterns.discoveries',
      title: patternText.title,
      subtitle: patternText.subtitle,
      icon: 'lightbulb-on-outline',
      href: '/discoveries',
    },
  ],
};
