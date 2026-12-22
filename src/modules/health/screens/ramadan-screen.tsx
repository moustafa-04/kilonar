import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, today } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import type { Db } from '@/core/db/types';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatDuration } from '@/core/i18n/format';
import { coreText } from '@/core/i18n/strings';
import { useFeatures } from '@/core/settings/core-settings-context';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { DateJumper } from '@/core/ui/date-jumper';
import { Icon } from '@/core/ui/icon';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';
import { radius, spacing, touchTarget, useTheme } from '@/core/ui/theme';

import { CityPicker } from '../components/city-picker';
import { cityFor, type CityId } from '../logic/cities';
import { clock, PRAYER_METHODS, prayerTimes } from '../logic/prayer-times';
import { type MealShares, normalShares, RAMADAN, RAMADAN_MEALS, RAMADAN_MODES } from '../logic/ramadan';
import { placeOn, ramadanDatesFor } from '../ramadan-overview';
import { healthSettings } from '../settings';
import { healthText } from '../strings';

const t = healthText.ramadan;
const MODE_OPTIONS = RAMADAN_MODES.map((value) => ({ value, label: t.modeOptions[value] }));
const METHOD_OPTIONS = PRAYER_METHODS.map((value) => ({ value, label: t.methods[value] }));
const clampTo = (min: number, max: number, v: number) => Math.min(max, Math.max(min, v));
/** Ramadan lasts 29 or 30 days: the last fast is 28 or 29 days after the first. */
const MIN_LAST = 28;
const MAX_LAST = 29;

/** Ramadan mode: on or off, the fasting days, the city, and the prayer times matched to the local calendar. */
export function RamadanScreen() {
  const db = useDb();
  const date = today();
  const gym = useFeatures().includes('gym');
  const { data: s } = useDbQuery([SETTINGS_TABLE], (d) => healthSettings.load(d));
  if (!s) return null;
  const save = <K extends keyof typeof s>(key: K, value: (typeof s)[K]) => void healthSettings.save(db, key, value);
  const dates = ramadanDatesFor(s, date);
  const city = cityFor(s.prayerCity);
  const times = city && prayerTimes(date, placeOn(s, city, date));
  const mode = s.ramadanMode;
  const shares = normalShares(s.ramadanShares);
  const stepShare = (meal: 'iftar' | 'midnight', dir: 1 | -1) => {
    const next: MealShares = { ...shares, [meal]: shares[meal] + dir * RAMADAN.shareStepPct };
    save('ramadanShares', normalShares(next));
  };

  return (
    <Page>
      <Card title={t.title} icon="moon-waning-crescent">
        <AppText variant="caption" color="textMuted">
          {t.mode}
        </AppText>
        <ChipGroup options={MODE_OPTIONS} value={mode} onChange={(v) => save('ramadanMode', v)} />
        <AppText variant="caption" color="textMuted">
          {t.modeHints[mode]}
        </AppText>
      </Card>

      <Card title={t.split} icon="silverware-fork-knife">
        <AppText variant="caption" color="textMuted">
          {t.splitHint}
        </AppText>
        <Stepper label={t.meals.iftar} value={t.pct(shares.iftar)} onStep={(dir) => stepShare('iftar', dir)} />
        <Stepper label={t.meals.midnight} value={t.pct(shares.midnight)} onStep={(dir) => stepShare('midnight', dir)} />
        <View style={styles.stepper}>
          <AppText variant="caption" color="textMuted" style={styles.flex}>
            {t.meals.suhoor}
          </AppText>
          <AppText variant="label" style={styles.value}>
            {t.pct(shares.suhoor)}
          </AppText>
        </View>
        {RAMADAN_MEALS.some((m) => shares[m] !== RAMADAN.shares[m]) ? (
          <Button label={t.resetSplit} icon="restore" variant="secondary" onPress={() => save('ramadanShares', { ...RAMADAN.shares })} />
        ) : null}
        <Stepper
          label={t.suhoorProtein}
          value={t.grams(s.ramadanSuhoorProteinG)}
          onStep={(dir) => save('ramadanSuhoorProteinG', clampTo(15, 80, s.ramadanSuhoorProteinG + dir * 5))}
        />
        <Stepper
          label={t.waterTarget}
          value={`${formatDecimal(s.ramadanWaterMl / 1000, 1, 2)} ${coreText.units.l}`}
          onStep={(dir) => save('ramadanWaterMl', clampTo(1000, 5000, s.ramadanWaterMl + dir * RAMADAN.waterGlassMl))}
        />
        {gym ? (
          <Stepper
            label={t.gymAfter}
            value={t.gymAfterValue(formatDuration(s.ramadanGymAfterMin))}
            onStep={(dir) => save('ramadanGymAfterMin', clampTo(30, 240, s.ramadanGymAfterMin + dir * 15))}
          />
        ) : null}
      </Card>

      {dates ? (
        <Card title={t.dates} icon="calendar-range">
          <AppText variant="caption" color="textMuted">
            {t.start}
          </AppText>
          <DateJumper
            date={dates.start}
            min={addDays(dates.start, -10)}
            max={addDays(dates.start, 10)}
            onChange={(start) => void saveDates(db, start, addDays(start, MAX_LAST))}
          />
          <AppText variant="caption" color="textMuted">
            {t.end}
          </AppText>
          <DateJumper
            date={dates.end}
            min={addDays(dates.start, MIN_LAST)}
            max={addDays(dates.start, MAX_LAST)}
            onChange={(end) => void saveDates(db, dates.start, end)}
          />
          <AppText variant="caption" color="textMuted">
            {s.ramadanDates ? t.ownDates : t.calendarDates}
          </AppText>
          {s.ramadanDates ? <Button label={t.useCalendar} icon="restore" variant="secondary" onPress={() => save('ramadanDates', null)} /> : null}
        </Card>
      ) : null}

      <Card title={t.place} icon="map-marker-outline">
        <CityPicker city={city} onPick={(id) => void pickCity(db, id)} />
        <AppText variant="caption" color="textMuted">
          {t.method}
        </AppText>
        <ChipGroup options={METHOD_OPTIONS} value={s.prayerMethod ?? city?.method ?? 'mwl'} onChange={(v) => save('prayerMethod', v)} />
        <Stepper
          label={t.fajrOffset}
          value={t.minutes(s.fajrOffsetMin)}
          onStep={(dir) => save('fajrOffsetMin', clampTo(-RAMADAN.maxOffsetMin, RAMADAN.maxOffsetMin, s.fajrOffsetMin + dir))}
        />
        <Stepper
          label={t.maghribOffset}
          value={t.minutes(s.maghribOffsetMin)}
          onStep={(dir) => save('maghribOffsetMin', clampTo(-RAMADAN.maxOffsetMin, RAMADAN.maxOffsetMin, s.maghribOffsetMin + dir))}
        />
        {city && times ? (
          <>
            <AppText variant="label" color="primary">
              {t.preview(city.name, clock(times.fajrMin), clock(times.maghribMin))}
            </AppText>
            <AppText variant="caption" color="textMuted">
              {t.previewHint}
            </AppText>
          </>
        ) : null}
      </Card>
    </Page>
  );
}

/** Another city: its country's usual method, and no minutes added for the mosque of the one before. */
async function pickCity(db: Db, id: CityId): Promise<void> {
  await healthSettings.save(db, 'prayerCity', id);
  await healthSettings.save(db, 'prayerMethod', null);
  await healthSettings.save(db, 'fajrOffsetMin', 0);
  await healthSettings.save(db, 'maghribOffsetMin', 0);
}

async function saveDates(db: Db, start: string, end: string): Promise<void> {
  const earliest = addDays(start, MIN_LAST);
  const latest = addDays(start, MAX_LAST);
  await healthSettings.save(db, 'ramadanDates', { start, end: end < earliest ? earliest : end > latest ? latest : end });
}

/** A value with − and + on either side. */
function Stepper({ label, value, onStep }: { label: string; value: string; onStep: (dir: 1 | -1) => void }) {
  const { colors } = useTheme();
  const button = (dir: 1 | -1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${dir > 0 ? '+' : '−'}`}
      hitSlop={4}
      onPress={() => onStep(dir)}
      style={[styles.step, { backgroundColor: colors.surfaceMuted }]}>
      <Icon name={dir > 0 ? 'plus' : 'minus'} size={20} color={colors.primary} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      <AppText variant="caption" color="textMuted" style={styles.flex}>
        {label}
      </AppText>
      {button(-1)}
      <AppText variant="label" style={styles.value}>
        {value}
      </AppText>
      {button(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: { minWidth: 56, textAlign: 'center' },
});
