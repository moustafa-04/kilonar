import { useState } from 'react';

import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { reminderSettings } from '@/core/notifications/reminder-settings';
import { turnReminders } from '@/core/notifications/reminders';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { FeaturesList } from '@/core/settings/features-list';
import { Card } from '@/core/ui/card';
import { SwitchRow } from '@/core/ui/switch-row';
import { AppText } from '@/core/ui/text';

import { setupText } from '../strings';

import { ConnectCard } from './connect-card';
import { StepTitle } from './parts';

const t = setupText.tracking;

/** What the app can take over: reading the watch and the food app, reminding, and the extras. All of it can wait. */
export function TrackingStep({ trains, onConnected }: { trains: boolean; onConnected: (on: boolean) => void }) {
  const db = useDb();
  const { data: reminders } = useDbQuery([SETTINGS_TABLE], (d) => reminderSettings.load(d));
  const [refused, setRefused] = useState(false);
  return (
    <>
      <StepTitle title={t.title} />
      <ConnectCard onConnected={onConnected} />
      <Card>
        <SwitchRow
          title={t.remind}
          subtitle={t.remindBody}
          value={reminders?.on ?? false}
          onChange={async (on) => setRefused(!(await turnReminders(db, on)))}
        />
        {refused ? (
          <AppText variant="caption" color="warning">
            {t.remindRefused}
          </AppText>
        ) : null}
      </Card>
      <Card title={t.extras} icon="puzzle-outline">
        <FeaturesList without={trains ? ['gym'] : ['gym', 'strengthGoal']} />
        <AppText variant="caption" color="textMuted">
          {t.extrasHint}
        </AppText>
      </Card>
    </>
  );
}
