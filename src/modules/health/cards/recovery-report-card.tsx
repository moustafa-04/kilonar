import { addDays, daysBetween, monthOf, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { Card } from '@/core/ui/card';
import { LineChart } from '@/core/ui/charts/line-chart';
import { AppText } from '@/core/ui/text';
import { useTheme } from '@/core/ui/theme';

import { loadRecovery } from '../recovery-overview';
import { healthText } from '../strings';
import { ACTIVITY_DAY, WORKOUT_HR } from '../tables';

const t = healthText.recovery;

/** Reports: recovery score over the last 30 days, with the "normal" line at 50. */
export function RecoveryReportCard() {
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery([ACTIVITY_DAY, WORKOUT_HR], (db) => loadRecovery(db, date), date);
  if (!data) return null;

  const first = data.history[0]?.date ?? date;
  const points = data.history.flatMap((r) => (r.score === null ? [] : [{ x: daysBetween(first, r.date), y: r.score }]));

  return (
    <Card title={t.historyTitle} icon="chart-line" accent="recoveryHigh" note={t.vsNormal}>
      {points.length < 2 ? (
        <AppText color="textMuted">{t.noData}</AppText>
      ) : (
        <LineChart
          lines={[
            { points: [{ x: 0, y: 50 }, { x: daysBetween(first, date), y: 50 }], color: colors.border, width: 1 },
            { points, color: colors.primary },
          ]}
          dots={{ points, color: colors.primary }}
          formatX={(x) => {
            const { day, month } = monthOf(addDays(first, x));
            return `${day}/${month}`;
          }}
          formatY={(y) => String(Math.round(y))}
        />
      )}
    </Card>
  );
}
