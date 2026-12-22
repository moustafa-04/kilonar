import { StyleSheet, View } from 'react-native';

import { startOfWeek, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatInteger, formatSigned } from '@/core/i18n/format';
import { coreSettings } from '@/core/settings/core-settings';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { getCheckIn } from '../checkin';
import { VerdictPill } from '../components/verdict-pill';
import { listPrograms } from '../repo/programs-repo';
import { healthText } from '../strings';
import { PROGRAMS, WEEKLY_CHECKINS } from '../tables';

/** Today, on the first day of the week only: the weekly verdict and the new calorie target. */
export function CheckInCard() {
  const date = today();
  const { data } = useDbQuery(
    [WEEKLY_CHECKINS, PROGRAMS, SETTINGS_TABLE],
    async (db) => {
      const { weekStartDay } = await coreSettings.load(db);
      if (startOfWeek(date, weekStartDay) !== date) return null;
      const checkIn = await getCheckIn(db, date);
      if (!checkIn) return null;
      const program = (await listPrograms(db)).find((p) => p.id === checkIn.programId) ?? null;
      return { checkIn, program };
    },
    date,
  );
  if (!data) return null;

  const { checkIn, program } = data;
  const t = healthText.checkIn;
  const kcal = healthText.nutrition.kcal;
  const change =
    checkIn.kcalTarget !== null && checkIn.previousTarget !== null ? checkIn.kcalTarget - checkIn.previousTarget : null;

  return (
    <Card title={t.title} icon="calendar-check">
      {checkIn.verdict && program ? (
        <View style={styles.verdict}>
          <VerdictPill verdict={checkIn.verdict} />
          <AppText>{healthText.verdictLine(checkIn.verdict, program.type)}</AppText>
        </View>
      ) : null}
      <View style={styles.row}>
        <Stat
          label={t.actualRate}
          value={checkIn.ratePctWk !== null ? `${formatSigned(checkIn.ratePctWk, 2)}%` : '—'}
          detail={
            checkIn.rateKgWk !== null ? `${formatSigned(checkIn.rateKgWk, 2)} ${healthText.weight.perWeek}` : undefined
          }
        />
        {program ? (
          <Stat
            label={t.targetBand}
            value={`${formatSigned(program.rateMinPct, 2)}% – ${formatSigned(program.rateMaxPct, 2)}%`}
          />
        ) : null}
      </View>
      <Stat
        label={t.newTarget}
        value={checkIn.kcalTarget !== null ? `${formatInteger(checkIn.kcalTarget)} ${kcal}` : '—'}
        detail={change !== null ? healthText.energy.changeFromLast(`${formatSigned(change)} ${kcal}`) : undefined}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  verdict: { gap: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.lg },
});
