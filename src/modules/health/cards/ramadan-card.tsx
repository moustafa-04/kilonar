import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatDecimal, formatDuration, formatInteger, formatShortDate, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ProgressBar } from '@/core/ui/progress-bar';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';

import { litres } from '../logic/hydration';
import { clock } from '../logic/prayer-times';
import { RAMADAN, type RamadanNight } from '../logic/ramadan';
import { loadRamadan } from '../ramadan-overview';
import { addRamadanWater } from '../repo/ramadan-water-repo';
import { healthText } from '../strings';
import { DAILY_LOG, RAMADAN_WATER, WEEKLY_CHECKINS } from '../tables';

const t = healthText.ramadan;

/** Food tab, in Ramadan right under the day's number: that food over iftar, a midnight meal and suhoor, and the water between them. */
export function RamadanCard() {
  const date = today();
  // Re-read every hour: before Fajr the night still belongs to yesterday's fast.
  const hour = new Date().getHours();
  const { data } = useDbQuery([DAILY_LOG, WEEKLY_CHECKINS, RAMADAN_WATER, SETTINGS_TABLE], (db) => loadRamadan(db), `${date}-${hour}`);
  if (!data) return null;
  const { status, city } = data;
  const settingsButton = <Button label={t.settings} icon="tune-variant" variant="secondary" onPress={() => router.push('/ramadan')} />;

  if (status.kind === 'noCity' || city === null) {
    return (
      <Card title={t.title} icon="moon-waning-crescent" accent="primary">
        <AppText>{t.pickCity}</AppText>
        {settingsButton}
      </Card>
    );
  }
  if (status.kind !== 'on') {
    return (
      <Card title={t.title} icon="moon-waning-crescent" accent="primary">
        <AppText>{status.kind === 'before' ? t.before(formatDays(status.daysUntil), formatShortDate(status.start)) : t.eve(clock(status.fajrMin))}</AppText>
        <AppText variant="caption" color="textMuted">
          {t.city(city.name)}
        </AppText>
        {settingsButton}
      </Card>
    );
  }

  const { night, gymMin } = status;
  return (
    <Card title={listText([t.title, t.day(night.dayNumber)])} icon="moon-waning-crescent" accent="primary">
      <AppText variant="label" color="primary">
        {t.times(clock(night.maghribMin), clock(night.fajrMin), formatDuration(night.windowMin))}
      </AppText>
      <Meals night={night} />
      {gymMin !== null ? (
        <AppText variant="label" color="primary">
          {t.gym(clock(gymMin), formatDuration(gymMin - night.maghribMin))}
        </AppText>
      ) : null}
      <WaterCount nightOf={status.nightOf} drunkMl={status.drunkMl} targetMl={status.waterTargetMl} />
      <Water night={night} />
      <AppText variant="caption" color="textMuted">
        {t.city(city.name)}
      </AppText>
      {settingsButton}
    </Card>
  );
}

function Meals({ night }: { night: RamadanNight }) {
  const known = night.meals.some((m) => m.kcal !== null);
  return (
    <View style={styles.list}>
      {night.meals.map((m) => (
        <View key={m.kind} style={styles.row}>
          <AppText variant="label" style={styles.time}>
            {clock(m.atMin)}
          </AppText>
          <View style={styles.flex}>
            <AppText>{t.meals[m.kind]}</AppText>
            {m.kcal !== null || m.proteinG !== null ? (
              <AppText variant="caption" color="textMuted">
                {t.meal(m.kcal === null ? null : formatInteger(m.kcal), m.proteinG === null ? null : formatInteger(m.proteinG))}
              </AppText>
            ) : null}
          </View>
        </View>
      ))}
      {night.meals.length === 2 ? (
        <AppText variant="caption" color="textMuted">
          {t.lastNight}
        </AppText>
      ) : null}
      {!known ? (
        <AppText variant="caption" color="textMuted">
          {t.noTarget}
        </AppText>
      ) : null}
    </View>
  );
}

/** Glasses between the iftar and Fajr, against the night's target. */
function WaterCount({ nightOf, drunkMl, targetMl }: { nightOf: string; drunkMl: number; targetMl: number }) {
  const db = useDb();
  const glass = RAMADAN.waterGlassMl;
  const done = drunkMl >= targetMl;
  return (
    <View style={styles.list}>
      <AppText variant="label" color={done ? 'success' : 'text'}>
        {done ? t.waterDone : t.waterCount(formatDecimal(litres(drunkMl), 1, 2), formatDecimal(litres(targetMl), 1, 2))}
      </AppText>
      <ProgressBar value={drunkMl} max={targetMl} color={done ? 'success' : 'primary'} />
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button label={t.glass(formatInteger(glass))} icon="cup-water" onPress={() => void addRamadanWater(db, nightOf, glass)} />
        </View>
        {drunkMl > 0 ? (
          <Button label={t.undoGlass} icon="undo" variant="secondary" onPress={() => void addRamadanWater(db, nightOf, -glass)} />
        ) : null}
      </View>
    </View>
  );
}

/** When to drink, spread from the iftar to Fajr: the reminders follow these. */
function Water({ night }: { night: RamadanNight }) {
  return (
    <View style={styles.list}>
      {night.water.map((w) => (
        <View key={w.kind} style={styles.row}>
          <AppText variant="caption" style={styles.time}>
            {clock(w.atMin)}
          </AppText>
          <AppText variant="caption" color="textMuted" style={styles.flex}>
            {listText([t.waterSlots[w.kind], w.ml === null ? null : t.ml(formatInteger(w.ml))])}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  time: { minWidth: 48, fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
});
