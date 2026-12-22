import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { today } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { useDbQuery } from '@/core/db/use-db-query';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { forwardChevron, Icon } from '@/core/ui/icon';
import { AppText } from '@/core/ui/text';
import { useTheme } from '@/core/ui/theme';

import { loadCarbSignal } from '../carb-overview';
import { CarbSignal } from '../components/carb-signal';
import { loadDiscoveries } from '../overview';
import { nothingFound, renderFinding } from '../render';
import { metricDefs } from '../repo';
import { patternText as t } from '../strings';
import { PATTERN_FEEDBACK, PATTERN_FINDINGS, PATTERN_RUNS } from '../tables';

const load = async (db: Db, date: string) => {
  const [discoveries, carbs] = await Promise.all([loadDiscoveries(db), loadCarbSignal(db, date)]);
  return { discoveries, carbs };
};

/**
 * Today: the week's best discovery (or that nothing new turned up), then for
 * those who train how carbs relate to it. Hidden until there is something to say.
 */
export function DiscoveryCard() {
  const { colors } = useTheme();
  const date = today();
  // Settings change after every Health Connect sync and with every workout logged or imported: new carbs and sessions.
  const { data } = useDbQuery(
    [PATTERN_RUNS, PATTERN_FINDINGS, PATTERN_FEEDBACK, SETTINGS_TABLE],
    (db) => load(db, date),
    date,
  );
  if (!data || (!data.discoveries.run && !data.carbs?.ok)) return null;
  const { discoveries, carbs } = data;
  const best = discoveries.thisWeek[0];
  const rendered = best ? renderFinding(best, metricDefs()) : null;

  return (
    <Card
      title={t.todayTitle}
      icon="lightbulb-on-outline"
      accent="primary"
      right={<Icon name={forwardChevron} size={20} color={colors.textMuted} />}>
      <Pressable accessibilityRole="button" onPress={() => router.push('/discoveries')}>
        {rendered ? (
          <>
            <AppText>{rendered.sentence}</AppText>
            <AppText variant="caption" color="textMuted">
              {rendered.basis}
            </AppText>
          </>
        ) : discoveries.run ? (
          <AppText color="textMuted">{discoveries.findings.length > 0 ? t.noNew : nothingFound(discoveries.run)}</AppText>
        ) : null}
      </Pressable>
      {carbs ? <CarbSignal result={carbs} divided={discoveries.run !== null} /> : null}
    </Card>
  );
}
