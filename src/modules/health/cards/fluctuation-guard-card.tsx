import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { Pill } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';

import { loadFluctuationGuard } from '../fluctuation-overview';
import { healthSettings } from '../settings';
import { healthText } from '../strings';
import { DAILY_LOG, WEEKLY_CHECKINS } from '../tables';

const t = healthText.fluctuation.guard;

/** Reports: what holding the target through fluctuations would have done on the real past weeks, and the switch. Hidden until there are enough of them. */
export function FluctuationGuardCard() {
  const db = useDb();
  const date = today();
  const { data } = useDbQuery([DAILY_LOG, WEEKLY_CHECKINS, SETTINGS_TABLE], (d) => loadFluctuationGuard(d, date), date);
  if (!data || (!data.on && !data.replay.enough)) return null;

  const { on, replay } = data;
  return (
    <Card title={t.title} icon="shield-check-outline" accent="weight" note={t.what} right={<Pill label={on ? t.on : t.off} tone={on ? 'success' : 'neutral'} />}>
      <AppText>{t.result(replay.weeks, replay.held.length)}</AppText>
      {replay.held.map((h) => (
        <AppText key={h.weekStart} variant="caption" color="textMuted">
          {t.heldWeek(formatShortDate(h.weekStart), formatSigned(h.changeKcal))}
        </AppText>
      ))}
      <Button
        label={on ? t.turnOff : t.turnOn}
        variant={on ? 'secondary' : 'primary'}
        onPress={() => void healthSettings.save(db, 'fluctuationGuardOn', !on)}
      />
    </Card>
  );
}
